const AuditLog = require('../models/AuditLog');
const DataRetentionPolicy = require('../models/DataRetentionPolicy');
const GDPRRequest = require('../models/GDPRRequest');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const Prescription = require('../models/Prescription');
const Payment = require('../models/Payment');
const Notification = require('../models/Notification');
const { validationResult } = require('express-validator');
const { dataMasker } = require('../middleware/securityMiddleware');

// Get audit logs
const getAuditLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      userId,
      action,
      resource,
      riskLevel,
      status,
      startDate,
      endDate,
    } = req.query;

    const query = {};

    if (userId) query.userId = userId;
    if (action) query.action = action;
    if (resource) query.resource = resource;
    if (riskLevel) query.riskLevel = riskLevel;
    if (status) query.status = status;

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const logs = await AuditLog.find(query)
      .populate('userId', 'profile.firstName profile.lastName email role')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await AuditLog.countDocuments(query);

    // Mask sensitive data in logs
    const maskedLogs = logs.map(log => ({
      ...log.toObject(),
      details: dataMasker.maskSensitiveData(log.details),
    }));

    res.json({
      success: true,
      data: maskedLogs,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get audit logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get security dashboard
const getSecurityDashboard = async (req, res) => {
  try {
    const { period = '7d' } = req.query;

    // Calculate date range
    const endDate = new Date();
    const startDate = new Date();
    if (period === '7d') startDate.setDate(endDate.getDate() - 7);
    else if (period === '30d') startDate.setDate(endDate.getDate() - 30);
    else if (period === '90d') startDate.setDate(endDate.getDate() - 90);

    // Failed login attempts
    const failedLogins = await AuditLog.countDocuments({
      action: 'failed_login',
      createdAt: { $gte: startDate },
    });

    // Suspicious activities
    const suspiciousActivities = await AuditLog.countDocuments({
      riskLevel: { $in: ['high', 'critical'] },
      createdAt: { $gte: startDate },
    });

    // Security incidents by type
    const incidentsByType = await AuditLog.aggregate([
      {
        $match: {
          action: { $in: ['security_incident', 'suspicious_activity'] },
          createdAt: { $gte: startDate },
        }
      },
      { $group: { _id: '$action', count: { $sum: 1 } } }
    ]);

    // Top risky IPs
    const riskyIPs = await AuditLog.aggregate([
      {
        $match: {
          riskLevel: { $in: ['high', 'critical'] },
          createdAt: { $gte: startDate },
        }
      },
      { $group: { _id: '$ipAddress', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // Recent security events
    const recentEvents = await AuditLog.find({
      riskLevel: { $in: ['high', 'critical'] },
      createdAt: { $gte: startDate },
    })
      .populate('userId', 'profile.firstName profile.lastName email')
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({
      success: true,
      data: {
        summary: {
          failedLogins,
          suspiciousActivities,
          totalIncidents: failedLogins + suspiciousActivities,
        },
        incidentsByType,
        riskyIPs,
        recentEvents: recentEvents.map(event => ({
          ...event.toObject(),
          details: dataMasker.maskSensitiveData(event.details),
        })),
        period,
      },
    });
  } catch (error) {
    console.error('Get security dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Create GDPR request
const createGDPRRequest = async (req, res) => {
  try {
    const { requestType, requestDetails, dataScope, verificationMethod } = req.body;

    // Check if user already has a pending request of this type
    const existingRequest = await GDPRRequest.findOne({
      userId: req.user._id,
      requestType,
      status: { $in: ['pending', 'in_progress'] },
    });

    if (existingRequest) {
      return res.status(400).json({
        success: false,
        message: 'You already have a pending request of this type',
      });
    }

    const gdprRequest = new GDPRRequest({
      userId: req.user._id,
      requestType,
      requestDetails,
      dataScope,
      verificationMethod,
    });

    await gdprRequest.save();

    // Log the GDPR request
    await AuditLog.logActivity({
      userId: req.user._id,
      action: 'gdpr_request',
      resource: 'gdpr',
      resourceId: gdprRequest._id,
      details: { requestType, verificationMethod },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      complianceFlags: ['gdpr'],
    });

    res.status(201).json({
      success: true,
      message: 'GDPR request submitted successfully',
      data: gdprRequest,
    });
  } catch (error) {
    console.error('Create GDPR request error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get user's GDPR requests
const getUserGDPRRequests = async (req, res) => {
  try {
    const requests = await GDPRRequest.find({ userId: req.user._id })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: requests,
    });
  } catch (error) {
    console.error('Get user GDPR requests error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Get all GDPR requests
const getAllGDPRRequests = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, requestType } = req.query;

    const query = {};
    if (status) query.status = status;
    if (requestType) query.requestType = requestType;

    const requests = await GDPRRequest.find(query)
      .populate('userId', 'profile.firstName profile.lastName email')
      .populate('processingDetails.assignedTo', 'profile.firstName profile.lastName')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await GDPRRequest.countDocuments(query);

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
    console.error('Get all GDPR requests error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Process GDPR request
const processGDPRRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { action, notes, rejectionReason } = req.body;

    const gdprRequest = await GDPRRequest.findById(id);

    if (!gdprRequest) {
      return res.status(404).json({
        success: false,
        message: 'GDPR request not found',
      });
    }

    if (action === 'assign') {
      await gdprRequest.assignTo(req.user._id, req.user._id);
    } else if (action === 'complete') {
      await gdprRequest.complete(req.user._id, notes);
    } else if (action === 'reject') {
      await gdprRequest.reject(req.user._id, rejectionReason);
    }

    res.json({
      success: true,
      message: `GDPR request ${action}d successfully`,
      data: gdprRequest,
    });
  } catch (error) {
    console.error('Process GDPR request error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Data export for GDPR
const exportUserData = async (req, res) => {
  try {
    const { dataScope } = req.body;

    const userData = {
      user: null,
      patient: null,
      appointments: [],
      prescriptions: [],
      payments: [],
      notifications: [],
      exportedAt: new Date(),
    };

    // Get user data
    if (dataScope.includePersonalData) {
      userData.user = await User.findById(req.user._id).select('-password');
      userData.patient = await Patient.findOne({ userId: req.user._id });
    }

    // Get medical data
    if (dataScope.includeMedicalData) {
      userData.appointments = await Appointment.find({ patientId: req.user._id });
      userData.prescriptions = await Prescription.find({ patientId: req.user._id });
    }

    // Get payment data
    if (dataScope.includePaymentData) {
      userData.payments = await Payment.find({ userId: req.user._id });
    }

    // Get communication data
    if (dataScope.includeCommunicationData) {
      userData.notifications = await Notification.find({ recipient: req.user._id });
    }

    // Apply date range filter if specified
    if (dataScope.dateRange) {
      const { startDate, endDate } = dataScope.dateRange;
      const filterByDate = (items) => items.filter(item =>
        item.createdAt >= new Date(startDate) && item.createdAt <= new Date(endDate)
      );

      userData.appointments = filterByDate(userData.appointments);
      userData.prescriptions = filterByDate(userData.prescriptions);
      userData.payments = filterByDate(userData.payments);
      userData.notifications = filterByDate(userData.notifications);
    }

    res.json({
      success: true,
      data: userData,
    });
  } catch (error) {
    console.error('Export user data error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Data deletion for GDPR (right to be forgotten)
const deleteUserData = async (req, res) => {
  try {
    const userId = req.user._id;

    // Soft delete user account
    await User.findByIdAndUpdate(userId, {
      isActive: false,
      deletedAt: new Date(),
      deletionReason: 'GDPR right to erasure',
    });

    // Anonymize personal data in related records
    await Patient.findOneAndUpdate(
      { userId },
      {
        $set: {
          'profile.firstName': 'Deleted',
          'profile.lastName': 'User',
          'contact.email': `deleted_${userId}@medlink.com`,
          'contact.phone': null,
          medicalHistory: [],
          allergies: [],
          emergencyContacts: [],
        }
      }
    );

    // Log the deletion
    await AuditLog.logActivity({
      userId,
      action: 'data_deletion',
      resource: 'gdpr',
      details: { type: 'right_to_erasure' },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      complianceFlags: ['gdpr'],
    });

    res.json({
      success: true,
      message: 'Your data has been deleted as per GDPR right to erasure',
    });
  } catch (error) {
    console.error('Delete user data error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get data retention policies
const getDataRetentionPolicies = async (req, res) => {
  try {
    const policies = await DataRetentionPolicy.find({ isActive: true })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: policies,
    });
  } catch (error) {
    console.error('Get data retention policies error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Create data retention policy
const createDataRetentionPolicy = async (req, res) => {
  try {
    const policy = new DataRetentionPolicy({
      ...req.body,
      createdBy: req.user._id,
    });

    await policy.save();

    res.status(201).json({
      success: true,
      message: 'Data retention policy created',
      data: policy,
    });
  } catch (error) {
    console.error('Create data retention policy error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Update data retention policy
const updateDataRetentionPolicy = async (req, res) => {
  try {
    const { id } = req.params;

    const policy = await DataRetentionPolicy.findByIdAndUpdate(
      id,
      req.body,
      { new: true }
    );

    if (!policy) {
      return res.status(404).json({
        success: false,
        message: 'Data retention policy not found',
      });
    }

    res.json({
      success: true,
      message: 'Data retention policy updated',
      data: policy,
    });
  } catch (error) {
    console.error('Update data retention policy error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  getAuditLogs,
  getSecurityDashboard,
  createGDPRRequest,
  getUserGDPRRequests,
  getAllGDPRRequests,
  processGDPRRequest,
  exportUserData,
  deleteUserData,
  getDataRetentionPolicies,
  createDataRetentionPolicy,
  updateDataRetentionPolicy,
};
