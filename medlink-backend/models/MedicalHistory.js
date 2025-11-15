const mongoose = require('mongoose');

const medicalHistorySchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  type: {
    type: String,
    enum: [
      'diagnosis',
      'treatment',
      'surgery',
      'hospitalization',
      'allergy',
      'medication',
      'vital_signs',
      'lab_result',
      'imaging',
      'vaccination',
      'other',
    ],
    required: true,
  },
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    maxlength: 1000,
  },
  date: {
    type: Date,
    required: true,
  },
  doctorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
  },
  facility: {
    name: String,
    address: String,
  },
  diagnosis: {
    code: String, // ICD-10 code
    description: String,
  },
  treatment: {
    type: String,
    medications: [{
      name: String,
      dosage: String,
      duration: String,
    }],
    procedures: [String],
    notes: String,
  },
  results: {
    value: String,
    unit: String,
    referenceRange: String,
    interpretation: String,
  },
  attachments: [{
    type: {
      type: String,
      enum: ['report', 'image', 'document'],
    },
    url: String,
    filename: String,
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  }],
  severity: {
    type: String,
    enum: ['mild', 'moderate', 'severe', 'critical'],
  },
  status: {
    type: String,
    enum: ['active', 'resolved', 'chronic', 'ongoing'],
    default: 'active',
  },
  followUp: {
    required: Boolean,
    date: Date,
    notes: String,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  isConfidential: {
    type: Boolean,
    default: false,
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
medicalHistorySchema.index({ patientId: 1, type: 1, date: -1 });
medicalHistorySchema.index({ patientId: 1, status: 1 });
medicalHistorySchema.index({ doctorId: 1 });
medicalHistorySchema.index({ 'diagnosis.code': 1 });

module.exports = mongoose.model('MedicalHistory', medicalHistorySchema);
