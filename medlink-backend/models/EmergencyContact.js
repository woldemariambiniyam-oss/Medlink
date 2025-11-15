const mongoose = require('mongoose');

const emergencyContactSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  name: {
    type: String,
    required: true,
    maxlength: 100,
  },
  relationship: {
    type: String,
    required: true,
    enum: [
      'spouse',
      'parent',
      'child',
      'sibling',
      'grandparent',
      'grandchild',
      'aunt',
      'uncle',
      'cousin',
      'friend',
      'neighbor',
      'colleague',
      'other',
    ],
  },
  phoneNumbers: [{
    type: {
      type: String,
      enum: ['mobile', 'home', 'work', 'other'],
      required: true,
    },
    number: {
      type: String,
      required: true,
      validate: {
        validator: function(v) {
          return /^\+?[\d\s\-\(\)]+$/.test(v);
        },
        message: 'Invalid phone number format',
      },
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
  }],
  email: {
    type: String,
    lowercase: true,
    validate: {
      validator: function(v) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      },
      message: 'Invalid email format',
    },
  },
  address: {
    street: String,
    city: String,
    state: String,
    zipCode: String,
    country: {
      type: String,
      default: 'Ethiopia',
    },
  },
  isPrimary: {
    type: Boolean,
    default: false,
  },
  canAuthorizeTreatment: {
    type: Boolean,
    default: false,
  },
  medicalProxy: {
    type: Boolean,
    default: false,
  },
  notificationPreferences: {
    sms: {
      type: Boolean,
      default: true,
    },
    email: {
      type: Boolean,
      default: true,
    },
    push: {
      type: Boolean,
      default: true,
    },
  },
  lastNotified: Date,
  notificationHistory: [{
    alertId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmergencyAlert',
    },
    notifiedAt: Date,
    method: {
      type: String,
      enum: ['sms', 'email', 'push', 'call'],
    },
    status: {
      type: String,
      enum: ['sent', 'delivered', 'failed'],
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
}, {
  timestamps: true,
});

// Indexes
emergencyContactSchema.index({ patientId: 1, isPrimary: -1 });
emergencyContactSchema.index({ patientId: 1, isActive: 1 });

// Ensure only one primary contact per patient
emergencyContactSchema.pre('save', async function(next) {
  if (this.isPrimary && this.isModified('isPrimary')) {
    await this.constructor.updateMany(
      { patientId: this.patientId, _id: { $ne: this._id } },
      { isPrimary: false }
    );
  }
  next();
});

module.exports = mongoose.model('EmergencyContact', emergencyContactSchema);
