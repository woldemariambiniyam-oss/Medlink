const mongoose = require('mongoose');

const reviewSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  doctorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Doctor',
    required: true,
  },
  appointmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Appointment',
  },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
  },
  title: {
    type: String,
    required: true,
    maxlength: 100,
  },
  comment: {
    type: String,
    required: true,
    maxlength: 500,
  },
  categories: {
    punctuality: {
      type: Number,
      min: 1,
      max: 5,
    },
    bedsideManner: {
      type: Number,
      min: 1,
      max: 5,
    },
    explanation: {
      type: Number,
      min: 1,
      max: 5,
    },
    treatment: {
      type: Number,
      min: 1,
      max: 5,
    },
    waitingTime: {
      type: Number,
      min: 1,
      max: 5,
    },
  },
  isVerified: {
    type: Boolean,
    default: false, // Verified if appointment was completed
  },
  isAnonymous: {
    type: Boolean,
    default: false,
  },
  helpful: {
    count: {
      type: Number,
      default: 0,
    },
    users: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    }],
  },
  response: {
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Doctor',
    },
    comment: {
      type: String,
      maxlength: 500,
    },
    respondedAt: Date,
  },
  status: {
    type: String,
    enum: ['active', 'hidden', 'reported'],
    default: 'active',
  },
  reportedBy: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reason: String,
    reportedAt: {
      type: Date,
      default: Date.now,
    },
  }],
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
reviewSchema.index({ doctorId: 1, createdAt: -1 });
reviewSchema.index({ patientId: 1, doctorId: 1 });
reviewSchema.index({ rating: 1 });
reviewSchema.index({ 'categories.punctuality': 1 });
reviewSchema.index({ 'categories.bedsideManner': 1 });
reviewSchema.index({ 'categories.explanation': 1 });
reviewSchema.index({ 'categories.treatment': 1 });
reviewSchema.index({ 'categories.waitingTime': 1 });

// Virtual for average rating
reviewSchema.virtual('averageRating').get(function() {
  const categories = this.categories;
  const values = Object.values(categories).filter(val => val !== undefined);
  if (values.length === 0) return this.rating;
  return (values.reduce((sum, val) => sum + val, 0) / values.length).toFixed(1);
});

module.exports = mongoose.model('Review', reviewSchema);
