const mongoose = require('mongoose');

const medicineSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  genericName: {
    type: String,
    required: true,
  },
  brandName: String,
  category: {
    type: String,
    enum: [
      'analgesics',
      'antibiotics',
      'antivirals',
      'antifungals',
      'antihypertensives',
      'antidiabetics',
      'cardiovascular',
      'respiratory',
      'gastrointestinal',
      'neurological',
      'psychiatric',
      'hormonal',
      'vitamins_supplements',
      'vaccines',
      'topical',
      'other',
    ],
    required: true,
  },
  dosageForm: {
    type: String,
    enum: [
      'tablet',
      'capsule',
      'syrup',
      'injection',
      'cream',
      'ointment',
      'drops',
      'inhaler',
      'patch',
      'powder',
      'other',
    ],
    required: true,
  },
  strength: {
    type: String,
    required: true, // e.g., "500mg", "10mg/ml"
  },
  manufacturer: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    maxlength: 1000,
  },
  indications: [String], // What it's used for
  contraindications: [String], // When not to use
  sideEffects: [String],
  interactions: [{
    medicine: String,
    severity: {
      type: String,
      enum: ['minor', 'moderate', 'major'],
    },
    description: String,
  }],
  storage: {
    temperature: String, // e.g., "Room temperature", "Refrigerate"
    conditions: String,
  },
  expiryPeriod: {
    type: Number, // months
    min: 1,
  },
  requiresPrescription: {
    type: Boolean,
    default: true,
  },
  controlled: {
    type: Boolean,
    default: false,
  },
  schedule: {
    type: String,
    enum: ['I', 'II', 'III', 'IV', 'V'], // Controlled substance schedules
  },
  barcode: String,
  imageUrl: String,
  isActive: {
    type: Boolean,
    default: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
medicineSchema.index({ name: 'text', genericName: 'text', brandName: 'text' });
medicineSchema.index({ category: 1 });
medicineSchema.index({ requiresPrescription: 1 });
medicineSchema.index({ isActive: 1 });

module.exports = mongoose.model('Medicine', medicineSchema);
