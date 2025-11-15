const mongoose = require('mongoose');

const callLogSchema = new mongoose.Schema({
  callId: {
    type: String,
    required: true,
    unique: true,
  },
  sessionId: {
    type: String,
    required: true,
  },
  callerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  receiverId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  callType: {
    type: String,
    enum: ['audio', 'video'],
    required: true,
  },
  status: {
    type: String,
    enum: ['initiated', 'ringing', 'connected', 'ended', 'missed', 'declined', 'failed'],
    default: 'initiated',
  },
  startTime: {
    type: Date,
    default: Date.now,
  },
  endTime: Date,
  duration: Number, // in seconds
  endReason: {
    type: String,
    enum: ['completed', 'declined', 'missed', 'network_error', 'user_ended', 'timeout'],
  },
  recording: {
    url: String,
    duration: Number,
    size: Number, // in bytes
    uploadedAt: Date,
  },
  quality: {
    audio: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'poor'],
    },
    video: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'poor'],
    },
    connection: {
      type: String,
      enum: ['excellent', 'good', 'fair', 'poor'],
    },
  },
  metadata: {
    callerDevice: String,
    receiverDevice: String,
    callerIP: String,
    receiverIP: String,
    callerUserAgent: String,
    receiverUserAgent: String,
    iceConnectionState: String,
    dataChannelState: String,
  },
  appointmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Appointment',
  },
  cost: {
    amount: Number,
    currency: {
      type: String,
      default: 'ETB',
    },
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
callLogSchema.index({ callId: 1 });
callLogSchema.index({ sessionId: 1 });
callLogSchema.index({ callerId: 1, createdAt: -1 });
callLogSchema.index({ receiverId: 1, createdAt: -1 });
callLogSchema.index({ status: 1 });
callLogSchema.index({ callType: 1 });
callLogSchema.index({ appointmentId: 1 });
callLogSchema.index({ createdAt: -1 });

// Method to end call
callLogSchema.methods.endCall = function(endReason = 'completed') {
  this.status = 'ended';
  this.endTime = new Date();
  this.endReason = endReason;

  if (this.startTime && this.endTime) {
    this.duration = Math.round((this.endTime - this.startTime) / 1000); // in seconds
  }

  return this.save();
};

// Method to mark as missed
callLogSchema.methods.markAsMissed = function() {
  this.status = 'missed';
  this.endReason = 'missed';
  return this.save();
};

// Method to mark as declined
callLogSchema.methods.markAsDeclined = function() {
  this.status = 'declined';
  this.endReason = 'declined';
  return this.save();
};

// Static method to get call history for user
callLogSchema.statics.getCallHistoryForUser = function(userId, limit = 20) {
  return this.find({
    $or: [{ callerId: userId }, { receiverId: userId }],
  })
    .populate('callerId', 'profile.firstName profile.lastName')
    .populate('receiverId', 'profile.firstName profile.lastName')
    .populate('appointmentId', 'date time')
    .sort({ createdAt: -1 })
    .limit(limit);
};

// Static method to get call statistics for user
callLogSchema.statics.getCallStatsForUser = function(userId, days = 30) {
  const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  return this.aggregate([
    {
      $match: {
        $or: [{ callerId: mongoose.Types.ObjectId(userId) }, { receiverId: mongoose.Types.ObjectId(userId) }],
        createdAt: { $gte: startDate },
      }
    },
    {
      $group: {
        _id: null,
        totalCalls: { $sum: 1 },
        connectedCalls: {
          $sum: { $cond: [{ $eq: ['$status', 'ended'] }, 1, 0] }
        },
        missedCalls: {
          $sum: { $cond: [{ $eq: ['$status', 'missed'] }, 1, 0] }
        },
        totalDuration: { $sum: '$duration' },
        audioCalls: {
          $sum: { $cond: [{ $eq: ['$callType', 'audio'] }, 1, 0] }
        },
        videoCalls: {
          $sum: { $cond: [{ $eq: ['$callType', 'video'] }, 1, 0] }
        },
      }
    }
  ]);
};

// Static method to get recent calls for dashboard
callLogSchema.statics.getRecentCalls = function(limit = 10) {
  return this.find()
    .populate('callerId', 'profile.firstName profile.lastName role')
    .populate('receiverId', 'profile.firstName profile.lastName role')
    .sort({ createdAt: -1 })
    .limit(limit);
};

module.exports = mongoose.model('CallLog', callLogSchema);
