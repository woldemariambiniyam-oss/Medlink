const mongoose = require('mongoose');

const notificationSettingsSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
  },
  global: {
    enabled: {
      type: Boolean,
      default: true,
    },
    quietHours: {
      enabled: {
        type: Boolean,
        default: false,
      },
      start: {
        type: String, // HH:MM format
        default: '22:00',
      },
      end: {
        type: String, // HH:MM format
        default: '08:00',
      },
    },
  },
  channels: {
    inApp: {
      enabled: {
        type: Boolean,
        default: true,
      },
    },
    push: {
      enabled: {
        type: Boolean,
        default: true,
      },
      deviceTokens: [{
        token: String,
        deviceType: {
          type: String,
          enum: ['ios', 'android', 'web'],
        },
        registeredAt: {
          type: Date,
          default: Date.now,
        },
      }],
    },
    email: {
      enabled: {
        type: Boolean,
        default: true,
      },
    },
    sms: {
      enabled: {
        type: Boolean,
        default: false,
      },
    },
  },
  categories: {
    appointments: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'push'],
      }],
      reminderTiming: {
        type: Number, // minutes before appointment
        default: 60,
      },
    },
    prescriptions: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'push'],
      }],
      refillReminder: {
        type: Boolean,
        default: true,
      },
    },
    payments: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'email'],
      }],
    },
    emergency: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'push', 'sms'],
      }],
    },
    pharmacy: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app', 'push'],
      }],
    },
    system: {
      enabled: {
        type: Boolean,
        default: true,
      },
      channels: [{
        type: String,
        enum: ['in_app', 'push', 'email', 'sms'],
        default: ['in_app'],
      }],
    },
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

// Update updatedAt on save
notificationSettingsSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  next();
});

// Method to check if notification should be sent
notificationSettingsSchema.methods.shouldSendNotification = function(type, channel) {
  // Check global settings
  if (!this.global.enabled) return false;

  // Check quiet hours
  if (this.global.quietHours.enabled) {
    const now = new Date();
    const currentTime = now.getHours() * 60 + now.getMinutes();
    const startTime = this.parseTime(this.global.quietHours.start);
    const endTime = this.parseTime(this.global.quietHours.end);

    if (this.isTimeInRange(currentTime, startTime, endTime)) {
      return false;
    }
  }

  // Check channel settings
  if (!this.channels[channel]?.enabled) return false;

  // Check category settings
  const category = this.getCategoryFromType(type);
  if (!this.categories[category]?.enabled) return false;

  // Check if channel is enabled for this category
  if (!this.categories[category].channels.includes(channel)) return false;

  return true;
};

// Helper method to parse time string to minutes
notificationSettingsSchema.methods.parseTime = function(timeString) {
  const [hours, minutes] = timeString.split(':').map(Number);
  return hours * 60 + minutes;
};

// Helper method to check if time is in range
notificationSettingsSchema.methods.isTimeInRange = function(current, start, end) {
  if (start <= end) {
    return current >= start && current <= end;
  } else {
    // Handle overnight range (e.g., 22:00 to 08:00)
    return current >= start || current <= end;
  }
};

// Helper method to get category from notification type
notificationSettingsSchema.methods.getCategoryFromType = function(type) {
  const categoryMap = {
    appointment_reminder: 'appointments',
    appointment_confirmed: 'appointments',
    appointment_cancelled: 'appointments',
    appointment_rescheduled: 'appointments',
    prescription_ready: 'prescriptions',
    prescription_refill: 'prescriptions',
    payment_successful: 'payments',
    payment_failed: 'payments',
    emergency_alert: 'emergency',
    emergency_update: 'emergency',
    pharmacy_order_ready: 'pharmacy',
    pharmacy_order_delivered: 'pharmacy',
    doctor_message: 'system',
    system_announcement: 'system',
    review_request: 'system',
    subscription_expiring: 'system',
    subscription_expired: 'system',
  };

  return categoryMap[type] || 'system';
};

// Method to add device token
notificationSettingsSchema.methods.addDeviceToken = function(token, deviceType) {
  // Remove existing token if it exists
  this.channels.push.deviceTokens = this.channels.push.deviceTokens.filter(
    device => device.token !== token
  );

  // Add new token
  this.channels.push.deviceTokens.push({
    token,
    deviceType,
    registeredAt: new Date(),
  });

  return this.save();
};

// Method to remove device token
notificationSettingsSchema.methods.removeDeviceToken = function(token) {
  this.channels.push.deviceTokens = this.channels.push.deviceTokens.filter(
    device => device.token !== token
  );

  return this.save();
};

module.exports = mongoose.model('NotificationSettings', notificationSettingsSchema);
