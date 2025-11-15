const mongoose = require('mongoose');

const specializationSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  nameAm: {
    type: String,
    required: true, // Amharic name
  },
  category: {
    type: String,
    required: true,
    enum: [
      'general_medicine',
      'internal_medicine',
      'pediatrics',
      'obstetrics_gynecology',
      'surgery',
      'orthopedics',
      'cardiology',
      'neurology',
      'psychiatry',
      'dermatology',
      'ophthalmology',
      'ent',
      'dentistry',
      'radiology',
      'pathology',
      'emergency_medicine',
      'anesthesiology',
      'urology',
      'nephrology',
      'endocrinology',
      'gastroenterology',
      'pulmonology',
      'rheumatology',
      'hematology',
      'oncology',
      'infectious_diseases',
      'sports_medicine',
      'occupational_medicine',
      'preventive_medicine',
      'other',
    ],
  },
  description: {
    type: String,
    maxlength: 500,
  },
  descriptionAm: {
    type: String,
    maxlength: 500,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  doctorCount: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
specializationSchema.index({ name: 1 });
specializationSchema.index({ category: 1 });
specializationSchema.index({ isActive: 1 });

module.exports = mongoose.model('Specialization', specializationSchema);
