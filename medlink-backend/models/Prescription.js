const mongoose = require('mongoose');

const prescriptionSchema = new mongoose.Schema({
  doctorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
    required: true,
  },
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  medications: [{
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    dosage: {
      type: String,
      required: true,
    },
    frequency: {
      type: String,
      required: true,
    },
    duration: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    instructions: {
      type: String,
      maxlength: 500,
    },
    refills: {
      type: Number,
      default: 0,
      min: 0,
    },
  }],
  issueDate: {
    type: Date,
    default: Date.now,
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  instructions: {
    type: String,
    maxlength: 1000,
  },
  digitalSignature: {
    type: String, // Base64 encoded signature
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'filled', 'expired', 'cancelled'],
    default: 'active',
  },
  filledBy: {
    pharmacyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Pharmacy',
    },
    filledAt: Date,
    pharmacistId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  pdfUrl: String, // URL to generated PDF
  notes: String,
}, {
  timestamps: true,
});

// Indexes for efficient queries
prescriptionSchema.index({ patientId: 1, status: 1 });
prescriptionSchema.index({ doctorId: 1, issueDate: -1 });
prescriptionSchema.index({ expiryDate: 1 });
prescriptionSchema.index({ 'medications.medicineId': 1 });

module.exports = mongoose.model('Prescription', prescriptionSchema);
