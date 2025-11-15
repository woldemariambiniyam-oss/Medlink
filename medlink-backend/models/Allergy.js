const mongoose = require('mongoose');

const allergySchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  allergen: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: [
      'drug',
      'food',
      'environmental',
      'contact',
      'other',
    ],
    required: true,
  },
  severity: {
    type: String,
    enum: ['mild', 'moderate', 'severe', 'life-threatening'],
    required: true,
  },
  reaction: {
    type: String,
    required: true,
  },
  symptoms: [String],
  firstReactionDate: Date,
  lastReactionDate: Date,
  diagnosisDate: Date,
  diagnosedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
  },
  treatment: {
    type: String,
    medications: [{
      name: String,
      dosage: String,
      whenToUse: String,
    }],
    avoidance: [String],
    emergencyPlan: String,
  },
  notes: String,
  status: {
    type: String,
    enum: ['active', 'resolved', 'under_control'],
    default: 'active',
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
allergySchema.index({ patientId: 1, type: 1 });
allergySchema.index({ patientId: 1, allergen: 1 });
allergySchema.index({ severity: 1 });

module.exports = mongoose.model('Allergy', allergySchema);
