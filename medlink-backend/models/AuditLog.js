const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  action: {
    type: String,
    required: true,
    enum: [
      'login', 'logout', 'password_change', 'profile_update',
      'appointment_create', 'appointment_update', 'appointment_cancel',
      'prescription_create', 'prescription_update',
      'payment_initiate', 'payment_complete', 'payment_refund',
      'file_upload', 'file_download', 'file_delete',
      'user_create', 'user_update', 'user_delete', 'user_suspend',
      'emergency_alert', 'emergency_response',
      'pharmacy_order_create', 'pharmacy_order_update',
      'notification_send', 'notification_read',
      'admin_action', 'system_config_change',
      'data_export', 'data_deletion', 'gdpr_request',
      'security_incident', 'failed_login', 'suspicious_activity',
    ],
  },
  resource: {
    type: String,
    required: true,
    enum: [
      'user', 'patient', 'doctor', 'pharmacy', 'appointment',
      'prescription', 'payment', 'file', 'notification',
      'emergency', 'pharmacy_order', 'system', 'audit', 'security',
    ],
  },
  resourceId: {
    type: mongoose.Schema.Types.ObjectId,
  },
  details: {
    type: mongoose.Schema.Types.Mixed, // Additional context about the action
  },
  ipAddress: {
    type: String,
    required: true,
  },
  userAgent: {
    type: String,
  },
  location: {
    country: String,
    city: String,
    coordinates: {
      latitude: Number,
      longitude: Number,
    },
  },
  sessionId: {
    type: String,
  },
  riskLevel: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'low',
  },
  status: {
    type: String,
    enum: ['success', 'failure', 'warning'],
    default: 'success',
  },
  errorMessage: {
    type: String,
  },
  complianceFlags: [{
    type: String,
    enum: ['gdpr', 'hipaa', 'data_retention', 'security_policy'],
  }],
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 365 * 24 * 60 * 60, // Auto-delete after 1 year
  },
});

// Indexes
auditLogSchema.index({ userId: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ resource: 1, resourceId: 1 });
auditLogSchema.index({ ipAddress: 1 });
auditLogSchema.index({ riskLevel: 1 });
auditLogSchema.index({ 'complianceFlags': 1 });
auditLogSchema.index({ createdAt: 1 });

// Static method to log activity
auditLogSchema.statics.logActivity = async function(data) {
  try {
    const log = new this(data);
    await log.save();
    return log;
  } catch (error) {
    console.error('Audit log error:', error);
    // Don't throw error to avoid breaking main functionality
  }
};

// Method to check for suspicious activity
auditLogSchema.statics.checkSuspiciousActivity = async function(userId, action, timeWindow = 3600000) { // 1 hour
  const startTime = new Date(Date.now() - timeWindow);

  const suspiciousPatterns = await this.aggregate([
    {
      $match: {
        userId: mongoose.Types.ObjectId(userId),
        createdAt: { $gte: startTime },
        action: action,
        status: 'failure',
      }
    },
    {
      $group: {
        _id: '$ipAddress',
        count: { $sum: 1 },
        lastAttempt: { $max: '$createdAt' },
      }
    },
    {
      $match: {
        count: { $gte: 5 }, // 5+ failed attempts from same IP
      }
    }
  ]);

  return suspiciousPatterns.length > 0;
};

module.exports = mongoose.model('AuditLog', auditLogSchema);
