const mongoose = require('mongoose');

const subscriptionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  planId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SubscriptionPlan',
    required: true,
  },
  planName: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ['active', 'inactive', 'cancelled', 'expired', 'suspended'],
    default: 'active',
  },
  billingCycle: {
    type: String,
    enum: ['monthly', 'quarterly', 'yearly'],
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
  },
  currency: {
    type: String,
    default: 'ETB',
  },
  startDate: {
    type: Date,
    default: Date.now,
  },
  endDate: Date,
  nextBillingDate: Date,
  autoRenew: {
    type: Boolean,
    default: true,
  },
  paymentMethod: {
    type: String,
    enum: ['chapa', 'card', 'mobile_money', 'bank_transfer'],
  },
  features: [{
    name: String,
    value: mongoose.Schema.Types.Mixed,
    limit: Number,
    used: {
      type: Number,
      default: 0,
    },
  }],
  usageStats: {
    appointmentsBooked: {
      type: Number,
      default: 0,
    },
    prescriptionsFilled: {
      type: Number,
      default: 0,
    },
    emergencyAlerts: {
      type: Number,
      default: 0,
    },
    storageUsed: {
      type: Number, // in MB
      default: 0,
    },
  },
  discounts: [{
    code: String,
    amount: Number,
    type: {
      type: String,
      enum: ['percentage', 'fixed'],
    },
    appliedAt: Date,
  }],
  cancellationReason: String,
  cancelledAt: Date,
  cancelledBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

// Indexes
subscriptionSchema.index({ userId: 1, status: 1 });
subscriptionSchema.index({ planId: 1 });
subscriptionSchema.index({ nextBillingDate: 1 });
subscriptionSchema.index({ endDate: 1 });

// Virtual for days remaining
subscriptionSchema.virtual('daysRemaining').get(function() {
  if (!this.endDate) return null;
  const now = new Date();
  const diffTime = this.endDate - now;
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
});

// Virtual for isExpired
subscriptionSchema.virtual('isExpired').get(function() {
  return this.endDate && this.endDate < new Date();
});

// Method to check feature usage
subscriptionSchema.methods.checkFeatureLimit = function(featureName, increment = 0) {
  const feature = this.features.find(f => f.name === featureName);
  if (!feature) return { allowed: false, reason: 'Feature not available in plan' };

  const newUsage = feature.used + increment;
  if (feature.limit !== -1 && newUsage > feature.limit) {
    return { allowed: false, reason: `Feature limit exceeded. Used: ${feature.used}, Limit: ${feature.limit}` };
  }

  return { allowed: true };
};

// Method to increment feature usage
subscriptionSchema.methods.incrementFeatureUsage = function(featureName, amount = 1) {
  const feature = this.features.find(f => f.name === featureName);
  if (feature) {
    feature.used += amount;
    return this.save();
  }
  return Promise.reject(new Error('Feature not found'));
};

module.exports = mongoose.model('Subscription', subscriptionSchema);
