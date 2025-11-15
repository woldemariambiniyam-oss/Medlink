const mongoose = require('mongoose');

const adminActionSchema = new mongoose.Schema({
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  action: {
    type: String,
    required: true,
    enum: [
      'user_suspend', 'user_activate', 'user_delete', 'user_role_change',
      'system_config_update', 'content_create', 'content_update', 'content_delete',
      'bulk_user_action', 'system_maintenance', 'backup_create', 'backup_restore',
      'gdpr_request_process', 'verification_approve', 'verification_reject',
      'report_generate', 'system_alert_acknowledge', 'other',
    ],
  },
  targetType: {
    type: String,
    enum: [
      'user', 'system_config', 'content', 'backup', 'gdpr_request',
      'verification_request', 'report', 'system_alert', 'other',
    ],
    required: true,
  },
  targetId: {
    type: mongoose.Schema.Types.ObjectId,
  },
  details: {
    type: mongoose.Schema.Types.Mixed, // Action-specific details
  },
  changes: {
    before: mongoose.Schema.Types.Mixed,
    after: mongoose.Schema.Types.Mixed,
  },
  reason: {
    type: String,
    maxlength: 500,
  },
  ipAddress: {
    type: String,
    required: true,
  },
  userAgent: String,
  riskLevel: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'low',
  },
  status: {
    type: String,
    enum: ['success', 'failure', 'pending', 'cancelled'],
    default: 'success',
  },
  errorMessage: String,
  requiresApproval: {
    type: Boolean,
    default: false,
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  approvedAt: Date,
  approvalReason: String,
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
adminActionSchema.index({ adminId: 1, createdAt: -1 });
adminActionSchema.index({ action: 1, createdAt: -1 });
adminActionSchema.index({ targetType: 1, targetId: 1 });
adminActionSchema.index({ riskLevel: 1 });
adminActionSchema.index({ status: 1 });
adminActionSchema.index({ requiresApproval: 1 });

// Auto-delete after 2 years
adminActionSchema.index({ createdAt: 1 }, { expireAfterSeconds: 2 * 365 * 24 * 60 * 60 });

// Static method to log admin action
adminActionSchema.statics.logAction = async function(data) {
  try {
    const action = new this(data);
    await action.save();

    // Also log to audit log
    const AuditLog = mongoose.model('AuditLog');
    await AuditLog.logActivity({
      userId: data.adminId,
      action: 'admin_action',
      resource: 'admin',
      resourceId: action._id,
      details: {
        action: data.action,
        targetType: data.targetType,
        targetId: data.targetId,
        riskLevel: data.riskLevel,
      },
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      riskLevel: data.riskLevel,
      status: data.status,
    });

    return action;
  } catch (error) {
    console.error('Admin action log error:', error);
    throw error;
  }
};

// Method to approve action
adminActionSchema.methods.approve = function(approvedBy, reason = '') {
  this.approvedBy = approvedBy;
  this.approvedAt = new Date();
  this.approvalReason = reason;
  this.requiresApproval = false;

  return this.save();
};

// Static method to get pending approvals
adminActionSchema.statics.getPendingApprovals = function() {
  return this.find({
    requiresApproval: true,
    status: 'pending',
  }).populate('adminId', 'profile.firstName profile.lastName email');
};

// Static method to get admin activity summary
adminActionSchema.statics.getActivitySummary = async function(adminId, days = 30) {
  const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const summary = await this.aggregate([
    {
      $match: {
        adminId: mongoose.Types.ObjectId(adminId),
        createdAt: { $gte: startDate },
      }
    },
    {
      $group: {
        _id: null,
        totalActions: { $sum: 1 },
        actionsByType: {
          $push: {
            action: '$action',
            riskLevel: '$riskLevel',
            status: '$status',
          }
        },
        highRiskActions: {
          $sum: { $cond: [{ $in: ['$riskLevel', ['high', 'critical']] }, 1, 0] }
        },
        failedActions: {
          $sum: { $cond: [{ $eq: ['$status', 'failure'] }, 1, 0] }
        },
      }
    }
  ]);

  return summary[0] || {
    totalActions: 0,
    actionsByType: [],
    highRiskActions: 0,
    failedActions: 0,
  };
};

module.exports = mongoose.model('AdminAction', adminActionSchema);
