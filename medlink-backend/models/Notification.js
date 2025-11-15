const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  type: {
    type: String,
    enum: [
      'appointment_reminder',
      'appointment_confirmed',
      'appointment_cancelled',
      'appointment_rescheduled',
      'prescription_ready',
      'prescription_refill',
      'payment_successful',
      'payment_failed',
      'emergency_alert',
      'emergency_update',
      'pharmacy_order_ready',
      'pharmacy_order_delivered',
      'doctor_message',
      'system_announcement',
      'review_request',
      'subscription_expiring',
      'subscription_expired',
      'other',
    ],
    required: true,
  },
  title: {
    type: String,
    required: true,
    maxlength: 200,
  },
  message: {
    type: String,
    required: true,
    maxlength: 1000,
  },
  data: {
    type: mongoose.Schema.Types.Mixed, // Additional data like appointmentId, orderId, etc.
  },
  channels: [{
    type: String,
    enum: ['in_app', 'push', 'email', 'sms'],
    default: ['in_app'],
  }],
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium',
  },
  status: {
    inApp: {
      type: String,
      enum: ['unread', 'read', 'archived'],
      default: 'unread',
    },
    push: {
      sent: { type: Boolean, default: false },
      sentAt: Date,
      error: String,
    },
    email: {
      sent: { type: Boolean, default: false },
      sentAt: Date,
      error: String,
    },
    sms: {
      sent: { type: Boolean, default: false },
      sentAt: Date,
      error: String,
    },
  },
  scheduledFor: Date, // For scheduled notifications
  expiresAt: Date, // When notification expires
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

// Indexes
notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, 'status.inApp': 1 });
notificationSchema.index({ type: 1 });
notificationSchema.index({ scheduledFor: 1 });
notificationSchema.index({ expiresAt: 1 });
notificationSchema.index({ isActive: 1 });

// Pre-save middleware to set expiration
notificationSchema.pre('save', function(next) {
  if (!this.expiresAt) {
    // Default expiration: 30 days for regular notifications, 7 days for urgent
    const days = this.priority === 'urgent' ? 7 : 30;
    this.expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }
  next();
});

// Method to mark as read
notificationSchema.methods.markAsRead = function() {
  this.status.inApp = 'read';
  return this.save();
};

// Method to archive
notificationSchema.methods.archive = function() {
  this.status.inApp = 'archived';
  return this.save();
};

// Static method to clean up expired notifications
notificationSchema.statics.cleanupExpired = function() {
  return this.updateMany(
    { expiresAt: { $lt: new Date() }, isActive: true },
    { isActive: false }
  );
};

module.exports = mongoose.model('Notification', notificationSchema);
