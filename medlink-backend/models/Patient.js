const mongoose = require('mongoose');
const User = require('./User');

const patientSchema = new mongoose.Schema({
  // Personal Information
  dateOfBirth: {
    type: Date,
    required: true,
  },
  gender: {
    type: String,
    enum: ['male', 'female', 'other'],
    required: true,
  },
  bloodType: {
    type: String,
    enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
  },
  height: {
    type: Number, // in cm
    min: 50,
    max: 250,
  },
  weight: {
    type: Number, // in kg
    min: 2,
    max: 500,
  },

  // Emergency Contacts
  emergencyContacts: [{
    name: {
      type: String,
      required: true,
    },
    relationship: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      required: true,
    },
    email: String,
  }],

  // Medical Details
  allergies: [{
    allergen: String,
    severity: {
      type: String,
      enum: ['mild', 'moderate', 'severe'],
    },
    notes: String,
  }],
  chronicConditions: [String],
  currentMedications: [{
    name: String,
    dosage: String,
    frequency: String,
    prescribedBy: String,
    startDate: Date,
  }],
  medicalHistory: [{
    condition: String,
    diagnosisDate: Date,
    treatment: String,
    notes: String,
  }],

  // Insurance Information
  insurance: {
    provider: String,
    policyNumber: String,
    groupNumber: String,
    expiryDate: Date,
  },

  // Preferences
  preferredLanguage: {
    type: String,
    enum: ['en', 'am'],
    default: 'en',
  },
  communicationPreferences: {
    sms: { type: Boolean, default: true },
    email: { type: Boolean, default: true },
    phone: { type: Boolean, default: false },
  },
});

// Index for efficient queries
patientSchema.index({ 'emergencyContacts.phone': 1 });
patientSchema.index({ 'allergies.allergen': 1 });

module.exports = User.discriminator('Patient', patientSchema);
