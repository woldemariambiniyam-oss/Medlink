const mongoose = require('mongoose');
const User = require('./User');

const doctorSchema = new mongoose.Schema({
  // Professional Information
  licenseNumber: {
    type: String,
    required: true,
    unique: true,
  },
  specialization: [{
    type: String,
    required: true,
  }],
  qualifications: [{
    degree: {
      type: String,
      required: true,
    },
    institution: {
      type: String,
      required: true,
    },
    year: {
      type: Number,
      required: true,
    },
    certificateUrl: String,
  }],
  experience: {
    type: Number, // years of experience
    min: 0,
  },

  // Practice Information
  practice: {
    name: String,
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
      country: {
        type: String,
        default: 'Ethiopia',
      },
      coordinates: {
        latitude: Number,
        longitude: Number,
      },
    },
    phone: String,
    email: String,
  },

  // Availability
  availability: {
    workingDays: [{
      type: String,
      enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
    }],
    workingHours: {
      start: String, // HH:MM format
      end: String,   // HH:MM format
    },
    timeZone: {
      type: String,
      default: 'Africa/Addis_Ababa',
    },
    breakTimes: [{
      start: String,
      end: String,
      days: [String],
    }],
  },

  // Services and Pricing
  consultationFee: {
    inPerson: {
      type: Number,
      min: 0,
    },
    virtual: {
      type: Number,
      min: 0,
    },
    currency: {
      type: String,
      default: 'ETB',
    },
  },
  services: [{
    name: String,
    description: String,
    duration: Number, // minutes
    fee: Number,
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

  // Verification Status
  isVerified: {
    type: Boolean,
    default: false,
  },
  verificationDocuments: [{
    type: {
      type: String,
      enum: ['license', 'certificate', 'id', 'photo'],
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

  // Languages
  languages: [{
    language: {
      type: String,
      enum: ['en', 'am', 'or', 'ti', 'so'], // English, Amharic, Oromo, Tigrinya, Somali
      required: true,
    },
    proficiency: {
      type: String,
      enum: ['basic', 'conversational', 'fluent', 'native'],
      required: true,
    },
  }],

  // Bio and Description
  bio: {
    type: String,
    maxlength: 1000,
  },
  awards: [String],
  publications: [{
    title: String,
    journal: String,
    year: Number,
    url: String,
  }],
});

// Indexes for efficient queries
doctorSchema.index({ specialization: 1 });
doctorSchema.index({ 'practice.address.city': 1 });
doctorSchema.index({ 'practice.address.coordinates': '2dsphere' });
doctorSchema.index({ licenseNumber: 1 });
doctorSchema.index({ rating: -1 });
// Text index for full-text search
doctorSchema.index({ 
  'profile.firstName': 'text', 
  'profile.lastName': 'text', 
  bio: 'text',
  'qualifications.degree': 'text'
});

module.exports = User.discriminator('Doctor', doctorSchema);
