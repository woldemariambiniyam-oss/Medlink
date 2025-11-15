const VerificationRequest = require('../models/VerificationRequest');
const ComplianceLog = require('../models/ComplianceLog');
const User = require('../models/User');
const File = require('../models/File');
const { validationResult } = require('express-validator');
const { notificationService } = require('../utils/notificationService');
const SystemLog = require('../models/SystemLog');

// Submit verification request
const submitVerificationRequest = async (req, res) => {
  try {
    const { verificationType, documents, personalInfo, professionalInfo, businessInfo } = req.body;

    // Check if user already has a pending request
    const existingRequest = await VerificationRequest.findOne({
      userId: req.user._id,
      status: { $in: ['pending', 'under_review', 'requires_changes'] },
    });

    if (existingRequest) {
      return res.status(400).json({
        success: false,
        message: 'You already have a pending verification request',
      });
    }

    // Validate documents
    if (!documents || documents.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one document is required',
      });
    }

    // Verify document ownership
    for (const doc of documents) {
      const file = await File.findById(doc.fileId);
      if (!file || file.uploadedBy.toString() !== req.user._id.toString()) {
        return res.status(400).json({
          success: false,
          message: 'Invalid document reference',
        });
      }
    }

    const verificationRequest = new VerificationRequest({
      userId: req.user._id,
      userType: req.user.role,
      verificationType,
      documents,
      personalInfo,
      professionalInfo,
      businessInfo,
    });

    await verificationRequest.save();

    // Add initial history entry
    await verificationRequest.addHistoryEntry('submitted', req.user._id, 'Verification request submitted');

    // Log compliance check
    await ComplianceLog.create({
      entityId: verificationRequest._id,
      entityType: 'verification_request',
      regulation: req.user.role === 'doctor' ? 'state_medical_board' : 'pharmacy_regulations',
      complianceType: 'license_verification',
      status: 'pending_review',
      severity: 'medium',
      description: `${req.user.role} license verification request submitted`,
      assignedTo: null, // Will be assigned by EFDA
    });

    // Send notification to EFDA staff
    await notificationService.createNotification({
      recipient: null, // System notification to EFDA role
      recipientRole: 'efda',
      type: 'verification_request_submitted',
      title: 'New Verification Request',
      message: `New ${req.user.role} verification request submitted`,
      data: {
        requestId: verificationRequest._id,
        userId: req.user._id,
        userType: req.user.role,
      },
    });

    // Log system event
    await SystemLog.logEvent({
      level: 'info',
      category: 'user_activity',
      message: `Verification request submitted by ${req.user.role}`,
      source: 'verificationController',
      userId: req.user._id,
      details: {
        requestId: verificationRequest._id,
        verificationType,
        documentCount: documents.length,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Verification request submitted successfully',
      data: verificationRequest,
    });
  } catch (error) {
    console.error('Submit verification request error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get user's verification requests
const getUserVerificationRequests = async (req, res) => {
  try {
    const requests = await VerificationRequest.find({ userId: req.user._id })
      .populate('reviewerId', 'profile.firstName profile.lastName')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: requests,
    });
  } catch (error) {
    console.error('Get user verification requests error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get pending verification requests (EFDA only)
const getPendingVerificationRequests = async (req, res) => {
  try {
    const { page = 1, limit = 20, userType, priority } = req.query;

    const query = {
      status: { $in: ['pending', 'under_review'] },
    };

    if (userType) query.userType = userType;
    if (priority) query.priority = priority;

    const requests = await VerificationRequest.find(query)
      .populate('userId', 'profile.firstName profile.lastName email phone')
      .populate('reviewerId', 'profile.firstName profile.lastName')
      .sort({ priority: -1, createdAt: 1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await VerificationRequest.countDocuments(query);

    res.json({
      success: true,
      data: requests,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get pending verification requests error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Assign reviewer to verification request
const assignVerificationRequest = async (req, res) => {
  try {
    const { id } = req.params;

    const request = await VerificationRequest.findById(id);

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Verification request not found',
      });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Request is not in pending status',
      });
    }

    await request.assignReviewer(req.user._id);

    // Update compliance log
    await ComplianceLog.findOneAndUpdate(
      { entityId: id, entityType: 'verification_request' },
      {
        status: 'under_review',
        assignedTo: req.user._id,
      }
    );

    res.json({
      success: true,
      message: 'Verification request assigned successfully',
      data: request,
    });
  } catch (error) {
    console.error('Assign verification request error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Review verification request
const reviewVerificationRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, notes, rejectionReason, requiredChanges } = req.body;

    const request = await VerificationRequest.findById(id)
      .populate('userId', 'profile.firstName profile.lastName email');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Verification request not found',
      });
    }

    if (request.reviewerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'You are not assigned to review this request',
      });
    }

    let notificationType, notificationMessage;

    switch (action) {
      case 'approve':
        await request.approve(req.user._id, notes);
        notificationType = 'verification_approved';
        notificationMessage = 'Your verification request has been approved';
        break;

      case 'reject':
        await request.reject(req.user._id, rejectionReason);
        notificationType = 'verification_rejected';
        notificationMessage = 'Your verification request has been rejected';
        break;

      case 'request_changes':
        await request.requestChanges(req.user._id, requiredChanges);
        notificationType = 'verification_changes_requested';
        notificationMessage = 'Changes requested for your verification request';
        break;

      default:
        return res.status(400).json({
          success: false,
          message: 'Invalid action',
        });
    }

    // Update compliance log
    const complianceStatus = action === 'approve' ? 'compliant' : 'non_compliant';
    await ComplianceLog.findOneAndUpdate(
      { entityId: id, entityType: 'verification_request' },
      {
        status: complianceStatus,
        reviewedBy: req.user._id,
        reviewDate: new Date(),
        findings: notes || rejectionReason,
        recommendations: action === 'request_changes' ? 'Submit requested changes' : '',
      }
    );

    // Send notification to user
    await notificationService.createNotification({
      recipient: request.userId._id,
      type: notificationType,
      title: 'Verification Request Update',
      message: notificationMessage,
      data: {
        requestId: request._id,
        reviewerNotes: notes,
        rejectionReason,
        requiredChanges,
      },
    });

    // Log system event
    await SystemLog.logEvent({
      level: action === 'approve' ? 'info' : 'warning',
      category: 'user_activity',
      message: `Verification request ${action}d`,
      source: 'verificationController',
      userId: req.user._id,
      details: {
        requestId: id,
        action,
        userId: request.userId._id,
      },
    });

    res.json({
      success: true,
      message: `Verification request ${action}d successfully`,
      data: request,
    });
  } catch (error) {
    console.error('Review verification request error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get verification compliance reports
const getComplianceReports = async (req, res) => {
  try {
    const { period = '30d', regulation } = req.query;

    // Calculate date range
    const endDate = new Date();
    const startDate = new Date();
    if (period === '7d') startDate.setDate(endDate.getDate() - 7);
    else if (period === '30d') startDate.setDate(endDate.getDate() - 30);
    else if (period === '90d') startDate.setDate(endDate.getDate() - 90);

    const query = {
      createdAt: { $gte: startDate, $lte: endDate },
    };

    if (regulation) query.regulation = regulation;

    // Get compliance summary
    const complianceSummary = await ComplianceLog.getComplianceSummary();

    // Get verification request stats
    const verificationStats = await VerificationRequest.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate, $lte: endDate },
        }
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
        }
      }
    ]);

    // Get expiring licenses
    const expiringLicenses = await VerificationRequest.getExpiringLicenses(30);

    res.json({
      success: true,
      data: {
        complianceSummary,
        verificationStats,
        expiringLicenses,
        period,
      },
    });
  } catch (error) {
    console.error('Get compliance reports error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get verification request details
const getVerificationRequestDetails = async (req, res) => {
  try {
    const { id } = req.params;

    const request = await VerificationRequest.findById(id)
      .populate('userId', 'profile.firstName profile.lastName email phone')
      .populate('reviewerId', 'profile.firstName profile.lastName')
      .populate('documents.fileId');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Verification request not found',
      });
    }

    // Check if user has permission to view this request
    const isOwner = request.userId._id.toString() === req.user._id.toString();
    const isReviewer = request.reviewerId && request.reviewerId._id.toString() === req.user._id.toString();
    const isEFDA = req.user.role === 'efda';

    if (!isOwner && !isReviewer && !isEFDA) {
      return res.status(403).json({
        success: false,
        message: 'Access denied',
      });
    }

    res.json({
      success: true,
      data: request,
    });
  } catch (error) {
    console.error('Get verification request details error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  submitVerificationRequest,
  getUserVerificationRequests,
  getPendingVerificationRequests,
  assignVerificationRequest,
  reviewVerificationRequest,
  getComplianceReports,
  getVerificationRequestDetails,
};
