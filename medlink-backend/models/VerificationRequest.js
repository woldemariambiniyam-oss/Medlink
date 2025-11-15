const mongoose = require('mongoose');

const verificationRequestSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  userType: {
    type: String,
    enum: ['doctor', 'pharmacy'],
    required: true,
  },
  status: {
    type: String,
    enum: ['pending', 'under_review', 'approved', 'rejected', 'requires_changes'],
    default: 'pending',
  },
  verificationType: {
    type: String,
    enum: ['license', 'certification', 'registration', 'accreditation'],
    required: true,
  },
  documents: [{
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      required: true,
    },
    fileName: String,
    documentType: {
      type: String,
      enum: [
        'medical_license', 'business_license', 'pharmacy_license',
        'certification', 'diploma', 'registration_certificate',
        'insurance_certificate', 'tax_certificate', 'other'
      ],
      required: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    verified: {
      type: Boolean,
      default: false,
    },
    verificationNotes: String,
  }],
  personalInfo: {
    fullName: String,
    dateOfBirth: Date,
    nationalId: String,
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: String,
    },
  },
  professionalInfo: {
    licenseNumber: String,
    issuingAuthority: String,
    issueDate: Date,
    expiryDate: Date,
    specializations: [String],
    yearsOfExperience: Number,
    education: [{
      institution: String,
      degree: String,
      graduationYear: Number,
      field: String,
    }],
  },
  businessInfo: {
    businessName: String,
    registrationNumber: String,
    taxId: String,
    businessType: String,
    operatingHours: {
      monday: { open: String, close: String },
      tuesday: { open: String, close: String },
      wednesday: { open: String, close: String },
      thursday: { open: String, close: String },
      friday: { open: String, close: String },
      saturday: { open: String, close: String },
      sunday: { open: String, close: String },
    },
    contactPerson: String,
    emergencyContact: {
      name: String,
      phone: String,
      relationship: String,
    },
  },
  reviewerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  reviewStartedAt: Date,
  reviewCompletedAt: Date,
  reviewNotes: String,
  rejectionReason: String,
  requiredChanges: [{
    field: String,
    reason: String,
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    completedAt: Date,
  }],
  verificationHistory: [{
    action: {
      type: String,
      enum: ['submitted', 'under_review', 'approved', 'rejected', 'changes_requested', 'changes_submitted'],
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
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium',
  },
  complianceFlags: [{
    type: String,
    enum: ['hipaa', 'gdpr', 'fdca', 'state_medical_board', 'pharmacy_regulations'],
  }],
  expiresAt: Date, // For license expiry tracking
  reminderSent: {
    type: Boolean,
    default: false,
  },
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
verificationRequestSchema.index({ userId: 1, userType: 1 });
verificationRequestSchema.index({ status: 1 });
verificationRequestSchema.index({ reviewerId: 1 });
verificationRequestSchema.index({ 'professionalInfo.expiryDate': 1 });
verificationRequestSchema.index({ expiresAt: 1 });
verificationRequestSchema.index({ priority: 1 });
verificationRequestSchema.index({ createdAt: -1 });

// Update updatedAt on save
verificationRequestSchema.pre('save', function(next) {
  this.updatedAt = new Date();

  // Set expiresAt based on license expiry
  if (this.professionalInfo && this.professionalInfo.expiryDate) {
    this.expiresAt = this.professionalInfo.expiryDate;
  }

  next();
});

// Method to add history entry
verificationRequestSchema.methods.addHistoryEntry = function(action, performedBy, notes = '', details = {}) {
  this.verificationHistory.push({
    action,
    performedBy,
    notes,
    details,
  });

  return this.save();
};

// Method to assign reviewer
verificationRequestSchema.methods.assignReviewer = function(reviewerId) {
  this.reviewerId = reviewerId;
  this.status = 'under_review';
  this.reviewStartedAt = new Date();

  return this.addHistoryEntry('under_review', reviewerId, 'Reviewer assigned');
};

// Method to approve request
verificationRequestSchema.methods.approve = function(reviewerId, notes = '') {
  this.status = 'approved';
  this.reviewCompletedAt = new Date();
  this.reviewNotes = notes;

  return this.addHistoryEntry('approved', reviewerId, notes);
};

// Method to reject request
verificationRequestSchema.methods.reject = function(reviewerId, reason) {
  this.status = 'rejected';
  this.reviewCompletedAt = new Date();
  this.rejectionReason = reason;

  return this.addHistoryEntry('rejected', reviewerId, reason);
};

// Method to request changes
verificationRequestSchema.methods.requestChanges = function(reviewerId, changes) {
  this.status = 'requires_changes';
  this.requiredChanges = changes.map(change => ({
    field: change.field,
    reason: change.reason,
  }));

  return this.addHistoryEntry('changes_requested', reviewerId, 'Changes requested', { changes });
};

// Static method to get expiring licenses
verificationRequestSchema.statics.getExpiringLicenses = function(daysAhead = 30) {
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + daysAhead);

  return this.find({
    status: 'approved',
    'professionalInfo.expiryDate': {
      $lte: futureDate,
      $gte: new Date(),
    },
  }).populate('userId', 'profile.firstName profile.lastName email');
};

// Static method to get pending reviews
verificationRequestSchema.statics.getPendingReviews = function() {
  return this.find({
    status: { $in: ['pending', 'under_review'] },
  })
    .populate('userId', 'profile.firstName profile.lastName email role')
    .sort({ priority: -1, createdAt: 1 });
};

module.exports = mongoose.model('VerificationRequest', verificationRequestSchema);
