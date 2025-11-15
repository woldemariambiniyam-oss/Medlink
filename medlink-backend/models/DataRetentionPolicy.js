const mongoose = require('mongoose');

const dataRetentionPolicySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  description: {
    type: String,
    required: true,
  },
  dataType: {
    type: String,
    required: true,
    enum: [
      'user_data', 'medical_records', 'payment_data', 'audit_logs',
      'notifications', 'files', 'emergency_data', 'analytics_data',
    ],
  },
  retentionPeriod: {
    type: Number, // Days
    required: true,
    min: 1,
  },
  retentionUnit: {
    type: String,
    enum: ['days', 'months', 'years'],
    default: 'days',
  },
  legalBasis: {
    type: String,
    enum: ['consent', 'contract', 'legal_obligation', 'legitimate_interest', 'gdpr'],
    required: true,
  },
  applicableRegions: [{
    type: String,
    enum: ['global', 'eu', 'us', 'ethiopia', 'africa'],
    default: ['global'],
  }],
  autoDelete: {
    type: Boolean,
    default: true,
  },
  exceptions: [{
    condition: String, // Description of when data should be retained longer
    extendedPeriod: Number, // Additional days
    extendedUnit: {
      type: String,
      enum: ['days', 'months', 'years'],
      default: 'days',
    },
  }],
  isActive: {
    type: Boolean,
    default: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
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

// Update updatedAt on save
dataRetentionPolicySchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Method to calculate retention date
dataRetentionPolicySchema.methods.getRetentionDate = function(baseDate = new Date()) {
  const period = this.retentionPeriod;
  const unit = this.retentionUnit;

  const retentionDate = new Date(baseDate);

  switch (unit) {
    case 'days':
      retentionDate.setDate(retentionDate.getDate() + period);
      break;
    case 'months':
      retentionDate.setMonth(retentionDate.getMonth() + period);
      break;
    case 'years':
      retentionDate.setFullYear(retentionDate.getFullYear() + period);
      break;
  }

  return retentionDate;
};

// Method to check if data should be deleted
dataRetentionPolicySchema.methods.shouldDelete = function(createdDate) {
  if (!this.autoDelete || !this.isActive) return false;

  const retentionDate = this.getRetentionDate(createdDate);
  return new Date() > retentionDate;
};

// Static method to get policy for data type
dataRetentionPolicySchema.statics.getPolicyForDataType = function(dataType, region = 'global') {
  return this.findOne({
    dataType,
    isActive: true,
    $or: [
      { applicableRegions: 'global' },
      { applicableRegions: region },
    ],
  }).sort({ createdAt: -1 });
};

module.exports = mongoose.model('DataRetentionPolicy', dataRetentionPolicySchema);
