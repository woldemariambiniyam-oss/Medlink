const mongoose = require('mongoose');
const User = require('./User');

const pharmacySchema = new mongoose.Schema({
  // Business Information
  businessName: {
    type: String,
    required: true,
  },
  licenseNumber: {
    type: String,
    required: true,
    unique: true,
  },
  taxId: String,

  // Location Information
  address: {
    street: {
      type: String,
      required: true,
    },
    city: {
      type: String,
      required: true,
    },
    state: String,
    zipCode: String,
    country: {
      type: String,
      default: 'Ethiopia',
    },
    coordinates: {
      latitude: {
        type: Number,
        required: true,
      },
      longitude: {
        type: Number,
        required: true,
      },
    },
  },

  // Contact Information
  businessPhone: {
    type: String,
    required: true,
  },
  businessEmail: String,
  website: String,

  // Operating Hours
  operatingHours: {
    monday: { open: String, close: String, isOpen: { type: Boolean, default: true } },
    tuesday: { open: String, close: String, isOpen: { type: Boolean, default: true } },
    wednesday: { open: String, close: String, isOpen: { type: Boolean, default: true } },
    thursday: { open: String, close: String, isOpen: { type: Boolean, default: true } },
    friday: { open: String, close: String, isOpen: { type: Boolean, default: true } },
    saturday: { open: String, close: String, isOpen: { type: Boolean, default: false } },
    sunday: { open: String, close: String, isOpen: { type: Boolean, default: false } },
  },

  // Services Offered
  services: [{
    type: String,
    enum: [
      'prescription_filling',
      'over_the_counter_medicine',
      'health_supplements',
      'medical_supplies',
      'vaccinations',
      'health_screening',
      'delivery',
      'online_consultation',
      'emergency_services',
    ],
  }],

  // Payment Methods
  paymentMethods: [{
    type: String,
    enum: ['cash', 'card', 'mobile_money', 'insurance', 'chapa'],
  }],

  // Verification and Compliance
  isVerified: {
    type: Boolean,
    default: false,
  },
  verificationDocuments: [{
    type: {
      type: String,
      enum: ['license', 'business_registration', 'tax_certificate', 'location_proof'],
    },
    url: String,
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
    verifiedAt: Date,
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  }],

  // Ratings and Reviews
  rating: {
    average: {
      type: Number,
      min: 0,
      max: 5,
      default: 0,
    },
    count: {
      type: Number,
      default: 0,
    },
  },

  // Delivery Information
  delivery: {
    isAvailable: {
      type: Boolean,
      default: false,
    },
    radius: Number, // in kilometers
    fee: Number,
    minimumOrder: Number,
    estimatedTime: String, // e.g., "30-60 minutes"
  },

  // Manager/Owner Information
  manager: {
    name: String,
    phone: String,
    email: String,
  },

  // Emergency Contact Information
  emergencyContact: {
    name: String,
    phone: String,
    email: String,
  },

  // Additional Information
  description: {
    type: String,
    maxlength: 1000,
  },
  established: Number, // year established
  certifications: [String],
  insuranceProviders: [String], // accepted insurance providers
});

// Indexes for efficient queries
pharmacySchema.index({ 'address.city': 1 });
pharmacySchema.index({ 'address.coordinates': '2dsphere' });
pharmacySchema.index({ services: 1 });
pharmacySchema.index({ licenseNumber: 1 });
pharmacySchema.index({ rating: -1 });

module.exports = User.discriminator('Pharmacy', pharmacySchema);
