const mongoose = require('mongoose');

const systemLogSchema = new mongoose.Schema({
  level: {
    type: String,
    enum: ['info', 'warning', 'error', 'critical'],
    required: true,
  },
  category: {
    type: String,
    enum: [
      'system', 'database', 'api', 'security', 'performance',
      'user_activity', 'payment', 'notification', 'file_upload',
      'emergency', 'maintenance', 'backup', 'other'
    ],
    required: true,
  },
  message: {
    type: String,
    required: true,
    maxlength: 1000,
  },
  details: {
    type: mongoose.Schema.Types.Mixed, // Additional context
  },
  source: {
    type: String, // Service or component name
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  ipAddress: String,
  userAgent: String,
  sessionId: String,
  requestId: String, // For tracking related requests
  responseTime: Number, // In milliseconds
  memoryUsage: {
    rss: Number,
    heapTotal: Number,
    heapUsed: Number,
    external: Number,
  },
  error: {
    name: String,
    message: String,
    stack: String,
    code: String,
  },
  tags: [String], // For filtering and searching
  resolved: {
    type: Boolean,
    default: false,
  },
  resolvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  resolvedAt: Date,
  resolution: String,
}, {
  timestamps: true,
});

// Indexes
systemLogSchema.index({ level: 1, createdAt: -1 });
systemLogSchema.index({ category: 1, createdAt: -1 });
systemLogSchema.index({ source: 1 });
systemLogSchema.index({ userId: 1 });
systemLogSchema.index({ requestId: 1 });
systemLogSchema.index({ tags: 1 });
systemLogSchema.index({ resolved: 1 });
systemLogSchema.index({ createdAt: 1 });

// Auto-delete logs older than 90 days
systemLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

// Static method to log system events
systemLogSchema.statics.logEvent = async function(data) {
  try {
    const log = new this(data);
    await log.save();
    return log;
  } catch (error) {
    console.error('System log error:', error);
  }
};

// Static method to get system health metrics
systemLogSchema.statics.getHealthMetrics = async function(hours = 24) {
  const startTime = new Date(Date.now() - hours * 60 * 60 * 1000);

  const metrics = await this.aggregate([
    { $match: { createdAt: { $gte: startTime } } },
    {
      $group: {
        _id: null,
        totalLogs: { $sum: 1 },
        errorCount: {
          $sum: { $cond: [{ $in: ['$level', ['error', 'critical']] }, 1, 0] }
        },
        warningCount: {
          $sum: { $cond: [{ $eq: ['$level', 'warning'] }, 1, 0] }
        },
        avgResponseTime: { $avg: '$responseTime' },
        maxResponseTime: { $max: '$responseTime' },
        categories: { $addToSet: '$category' },
      }
    }
  ]);

  return metrics[0] || {
    totalLogs: 0,
    errorCount: 0,
    warningCount: 0,
    avgResponseTime: 0,
    maxResponseTime: 0,
    categories: [],
  };
};

// Method to resolve a log entry
systemLogSchema.methods.resolve = function(resolvedBy, resolution) {
  this.resolved = true;
  this.resolvedBy = resolvedBy;
  this.resolvedAt = new Date();
  this.resolution = resolution;

  return this.save();
};

module.exports = mongoose.model('SystemLog', systemLogSchema);
