const mongoose = require('mongoose');

const chatSessionSchema = new mongoose.Schema({
  sessionId: {
    type: String,
    required: true,
    unique: true,
  },
  participants: [{
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ['patient', 'doctor', 'pharmacy'],
      required: true,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    leftAt: Date,
  }],
  appointmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Appointment',
  },
  type: {
    type: String,
    enum: ['consultation', 'follow_up', 'emergency', 'general'],
    default: 'general',
  },
  status: {
    type: String,
    enum: ['active', 'ended', 'scheduled'],
    default: 'active',
  },
  startTime: {
    type: Date,
    default: Date.now,
  },
  endTime: Date,
  duration: Number, // in minutes
  topic: {
    type: String,
    maxlength: 200,
  },
  notes: {
    type: String,
    maxlength: 1000,
  },
  recording: {
    url: String,
    duration: Number,
    size: Number, // in bytes
    uploadedAt: Date,
  },
  metadata: {
    browserInfo: String,
    ipAddress: String,
    deviceType: String,
    connectionQuality: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'poor'],
    },
  },
  tags: [String], // for categorization
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
chatSessionSchema.index({ sessionId: 1 });
chatSessionSchema.index({ 'participants.userId': 1 });
chatSessionSchema.index({ appointmentId: 1 });
chatSessionSchema.index({ status: 1 });
chatSessionSchema.index({ type: 1 });
chatSessionSchema.index({ createdAt: -1 });

// Update updatedAt on save
chatSessionSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Method to add participant
chatSessionSchema.methods.addParticipant = function(userId, role) {
  if (!this.participants.some(p => p.userId.toString() === userId.toString())) {
    this.participants.push({
      userId,
      role,
      joinedAt: new Date(),
    });
  }
  return this.save();
};

// Method to remove participant
chatSessionSchema.methods.removeParticipant = function(userId) {
  const participant = this.participants.find(p => p.userId.toString() === userId.toString());
  if (participant) {
    participant.leftAt = new Date();
  }
  return this.save();
};

// Method to end session
chatSessionSchema.methods.endSession = function() {
  this.status = 'ended';
  this.endTime = new Date();
  if (this.startTime && this.endTime) {
    this.duration = Math.round((this.endTime - this.startTime) / (1000 * 60)); // in minutes
  }
  return this.save();
};

// Static method to get active sessions for user
chatSessionSchema.statics.getActiveSessionsForUser = function(userId) {
  return this.find({
    'participants.userId': userId,
    status: 'active',
  }).populate('participants.userId', 'profile.firstName profile.lastName');
};

// Static method to get session history for user
chatSessionSchema.statics.getSessionHistoryForUser = function(userId, limit = 20) {
  return this.find({
    'participants.userId': userId,
    status: 'ended',
  })
    .populate('participants.userId', 'profile.firstName profile.lastName')
    .populate('createdBy', 'profile.firstName profile.lastName')
    .sort({ createdAt: -1 })
    .limit(limit);
};

module.exports = mongoose.model('ChatSession', chatSessionSchema);
