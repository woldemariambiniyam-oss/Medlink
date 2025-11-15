const mongoose = require('mongoose');

const complianceLogSchema = new mongoose.Schema({
  entityId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true, // Can reference User, VerificationRequest, etc.
  },
  entityType: {
    type: String,
    enum: ['user', 'verification_request', 'pharmacy', 'doctor', 'system'],
    required: true,
  },
  regulation: {
    type: String,
    enum: [
      'hipaa', 'gdpr', 'fdca', 'state_medical_board',
      'pharmacy_regulations', 'data_protection', 'privacy_policy',
      'medical_ethics', 'insurance_regulations', 'other'
    ],
    required: true,
  },
  complianceType: {
    type: String,
    enum: [
      'license_verification', 'data_privacy', 'record_keeping',
      'consent_management', 'audit_trail', 'security_measures',
      'training_completion', 'policy_acknowledgment', 'incident_reporting',
      'regulatory_filing', 'other'
    ],
    required: true,
  },
  status: {
    type: String,
    enum: ['compliant', 'non_compliant', 'pending_review', 'under_review', 'resolved'],
    required: true,
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium',
  },
  description: {
    type: String,
    required: true,
    maxlength: 1000,
  },
  findings: {
    type: String,
    maxlength: 2000,
  },
  recommendations: {
    type: String,
    maxlength: 2000,
  },
  evidence: [{
    type: {
      type: String,
      enum: ['document', 'screenshot', 'log', 'report', 'other'],
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
    },
    description: String,
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  }],
  assignedTo: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  reviewedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  reviewDate: Date,
  dueDate: Date,
  resolutionDate: Date,
  resolution: String,
  followUpRequired: {
    type: Boolean,
    default: false,
  },
  followUpDate: Date,
  followUpNotes: String,
  riskAssessment: {
    likelihood: {
      type: String,
      enum: ['very_low', 'low', 'medium', 'high', 'very_high'],
    },
    impact: {
      type: String,
      enum: ['very_low', 'low', 'medium', 'high', 'very_high'],
    },
    overallRisk: {
      type: String,
      enum: ['very_low', 'low', 'medium', 'high', 'very_high'],
    },
  },
  complianceHistory: [{
    action: {
      type: String,
      enum: ['created', 'assigned', 'reviewed', 'resolved', 'follow_up_scheduled', 'follow_up_completed'],
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    notes: String,
    details: mongoose.Schema.Types.Mixed,
  }],
  tags: [String], // For categorization and filtering
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
complianceLogSchema.index({ entityId: 1, entityType: 1 });
complianceLogSchema.index({ regulation: 1 });
complianceLogSchema.index({ complianceType: 1 });
complianceLogSchema.index({ status: 1 });
complianceLogSchema.index({ severity: 1 });
complianceLogSchema.index({ assignedTo: 1 });
complianceLogSchema.index({ dueDate: 1 });
complianceLogSchema.index({ tags: 1 });
complianceLogSchema.index({ createdAt: -1 });

// Update updatedAt on save
complianceLogSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Method to add history entry
complianceLogSchema.methods.addHistoryEntry = function(action, performedBy, notes = '', details = {}) {
  this.complianceHistory.push({
    action,
    performedBy,
    notes,
    details,
  });

  return this.save();
};

// Method to assign compliance task
complianceLogSchema.methods.assignTo = function(assignedBy, assignedTo) {
  this.assignedTo = assignedTo;

  return this.addHistoryEntry('assigned', assignedBy, `Assigned to ${assignedTo}`);
};

// Method to mark as reviewed
complianceLogSchema.methods.markReviewed = function(reviewedBy, findings = '', recommendations = '') {
  this.reviewedBy = reviewedBy;
  this.reviewDate = new Date();
  this.findings = findings;
  this.recommendations = recommendations;

  return this.addHistoryEntry('reviewed', reviewedBy, 'Compliance review completed', {
    findings,
    recommendations,
  });
};

// Method to resolve compliance issue
complianceLogSchema.methods.resolve = function(resolvedBy, resolution) {
  this.status = 'resolved';
  this.resolutionDate = new Date();
  this.resolution = resolution;

  return this.addHistoryEntry('resolved', resolvedBy, resolution);
};

// Static method to get overdue compliance items
complianceLogSchema.statics.getOverdueItems = function() {
  return this.find({
    status: { $ne: 'resolved' },
    dueDate: { $lt: new Date() },
  }).populate('assignedTo', 'profile.firstName profile.lastName email');
};

// Static method to get compliance summary by regulation
complianceLogSchema.statics.getComplianceSummary = function() {
  return this.aggregate([
    {
      $group: {
        _id: '$regulation',
        total: { $sum: 1 },
        compliant: {
          $sum: { $cond: [{ $eq: ['$status', 'compliant'] }, 1, 0] }
        },
        nonCompliant: {
          $sum: { $cond: [{ $eq: ['$status', 'non_compliant'] }, 1, 0] }
        },
        pending: {
          $sum: { $cond: [{ $in: ['$status', ['pending_review', 'under_review']] }, 1, 0] }
        },
        critical: {
          $sum: { $cond: [{ $eq: ['$severity', 'critical'] }, 1, 0] }
        },
      }
    },
    {
      $project: {
        regulation: '$_id',
        total: 1,
        compliant: 1,
        nonCompliant: 1,
        pending: 1,
        critical: 1,
        complianceRate: {
          $cond: [
            { $eq: ['$total', 0] },
            0,
            { $multiply: [{ $divide: ['$compliant', '$total'] }, 100] }
          ]
        },
      }
    }
  ]);
};

// Static method to get high-risk compliance items
complianceLogSchema.statics.getHighRiskItems = function() {
  return this.find({
    severity: { $in: ['high', 'critical'] },
    status: { $ne: 'resolved' },
  })
    .populate('assignedTo', 'profile.firstName profile.lastName email')
    .sort({ severity: -1, dueDate: 1 });
};

module.exports = mongoose.model('ComplianceLog', complianceLogSchema);
