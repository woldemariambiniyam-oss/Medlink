const mongoose = require('mongoose');

const gdprRequestSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  requestType: {
    type: String,
    required: true,
    enum: [
      'data_access',      // Right to access personal data
      'data_rectification', // Right to rectify inaccurate data
      'data_erasure',     // Right to erasure (right to be forgotten)
      'data_portability', // Right to data portability
      'restrict_processing', // Right to restrict processing
      'object_processing',   // Right to object to processing
      'automated_decision_making', // Rights related to automated decision making
    ],
  },
  status: {
    type: String,
    enum: ['pending', 'in_progress', 'completed', 'rejected', 'cancelled'],
    default: 'pending',
  },
  requestDetails: {
    type: String,
    maxlength: 1000,
  },
  dataScope: {
    includePersonalData: {
      type: Boolean,
      default: true,
    },
    includeMedicalData: {
      type: Boolean,
      default: false,
    },
    includePaymentData: {
      type: Boolean,
      default: false,
    },
    includeCommunicationData: {
      type: Boolean,
      default: false,
    },
    dateRange: {
      startDate: Date,
      endDate: Date,
    },
  },
  verificationMethod: {
    type: String,
    enum: ['identity_document', 'email_verification', 'phone_verification', 'in_person'],
    required: true,
  },
  verificationDocuments: [{
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
    },
    fileName: String,
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  }],
  processingDetails: {
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    startedAt: Date,
    completedAt: Date,
    rejectionReason: String,
    notes: String,
  },
  dataExport: {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
    },
    fileName: String,
    fileSize: Number,
    exportedAt: Date,
    downloadUrl: String,
    expiresAt: Date,
  },
  legalBasis: {
    type: String,
    enum: ['gdpr_article_15', 'gdpr_article_16', 'gdpr_article_17', 'gdpr_article_20', 'gdpr_article_21', 'gdpr_article_22'],
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium',
  },
  deadline: {
    type: Date, // GDPR requires response within 30 days
  },
  followUpRequests: [{
    date: {
      type: Date,
      default: Date.now,
    },
    message: String,
    respondedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  }],
  auditTrail: [{
    action: {
      type: String,
      enum: ['created', 'assigned', 'started', 'completed', 'rejected', 'cancelled', 'follow_up'],
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    details: String,
  }],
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
gdprRequestSchema.index({ userId: 1, createdAt: -1 });
gdprRequestSchema.index({ status: 1 });
gdprRequestSchema.index({ requestType: 1 });
gdprRequestSchema.index({ deadline: 1 });
gdprRequestSchema.index({ 'processingDetails.assignedTo': 1 });

// Update updatedAt on save
gdprRequestSchema.pre('save', function(next) {
  this.updatedAt = new Date();

  // Set deadline if not set (30 days from creation)
  if (!this.deadline) {
    this.deadline = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  next();
});

// Method to add audit entry
gdprRequestSchema.methods.addAuditEntry = function(action, performedBy, details = '') {
  this.auditTrail.push({
    action,
    performedBy,
    details,
  });

  return this.save();
};

// Method to assign request
gdprRequestSchema.methods.assignTo = function(assignedBy, assignedTo) {
  this.processingDetails.assignedTo = assignedTo;
  this.status = 'in_progress';
  this.processingDetails.startedAt = new Date();

  return this.addAuditEntry('assigned', assignedBy, `Assigned to ${assignedTo}`);
};

// Method to complete request
gdprRequestSchema.methods.complete = function(completedBy, notes = '') {
  this.status = 'completed';
  this.processingDetails.completedAt = new Date();
  this.processingDetails.notes = notes;

  return this.addAuditEntry('completed', completedBy, notes);
};

// Method to reject request
gdprRequestSchema.methods.reject = function(rejectedBy, reason) {
  this.status = 'rejected';
  this.processingDetails.rejectionReason = reason;
  this.processingDetails.completedAt = new Date();

  return this.addAuditEntry('rejected', rejectedBy, reason);
};

// Static method to get overdue requests
gdprRequestSchema.statics.getOverdueRequests = function() {
  return this.find({
    status: { $in: ['pending', 'in_progress'] },
    deadline: { $lt: new Date() },
  });
};

// Static method to get requests by status
gdprRequestSchema.statics.getRequestsByStatus = function(status) {
  return this.find({ status }).populate('userId', 'profile.firstName profile.lastName email');
};

module.exports = mongoose.model('GDPRRequest', gdprRequestSchema);
