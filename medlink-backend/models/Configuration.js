const mongoose = require('mongoose');

const configurationSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
  },
  value: {
    type: mongoose.Schema.Types.Mixed, // Can be string, number, boolean, or object
    required: true,
  },
  type: {
    type: String,
    enum: ['string', 'number', 'boolean', 'object', 'array'],
    required: true,
  },
  category: {
    type: String,
    enum: [
      'system', 'security', 'payment', 'notification', 'email',
      'file_upload', 'rate_limiting', 'maintenance', 'feature_flags',
      'third_party', 'compliance', 'performance'
    ],
    required: true,
  },
  description: {
    type: String,
    required: true,
    maxlength: 500,
  },
  defaultValue: {
    type: mongoose.Schema.Types.Mixed,
  },
  validation: {
    required: {
      type: Boolean,
      default: false,
    },
    min: Number,
    max: Number,
    pattern: String,
    enum: [String], // Allowed values for string type
  },
  isPublic: {
    type: Boolean,
    default: false, // Whether this can be accessed by non-admin users
  },
  requiresRestart: {
    type: Boolean,
    default: false, // Whether changing this requires server restart
  },
  environment: {
    type: String,
    enum: ['development', 'staging', 'production', 'all'],
    default: 'all',
  },
  lastModifiedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  lastModifiedAt: {
    type: Date,
    default: Date.now,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
configurationSchema.index({ key: 1 });
configurationSchema.index({ category: 1 });
configurationSchema.index({ isPublic: 1 });
configurationSchema.index({ environment: 1 });

// Update lastModifiedAt on save
configurationSchema.pre('save', function(next) {
  this.lastModifiedAt = new Date();
  next();
});

// Method to validate value against constraints
configurationSchema.methods.validateValue = function(value) {
  const validation = this.validation;

  if (validation.required && (value === null || value === undefined || value === '')) {
    throw new Error(`${this.key} is required`);
  }

  if (this.type === 'number') {
    if (typeof value !== 'number') {
      throw new Error(`${this.key} must be a number`);
    }
    if (validation.min !== undefined && value < validation.min) {
      throw new Error(`${this.key} must be at least ${validation.min}`);
    }
    if (validation.max !== undefined && value > validation.max) {
      throw new Error(`${this.key} must be at most ${validation.max}`);
    }
  }

  if (this.type === 'string') {
    if (typeof value !== 'string') {
      throw new Error(`${this.key} must be a string`);
    }
    if (validation.pattern && !new RegExp(validation.pattern).test(value)) {
      throw new Error(`${this.key} does not match required pattern`);
    }
    if (validation.enum && !validation.enum.includes(value)) {
      throw new Error(`${this.key} must be one of: ${validation.enum.join(', ')}`);
    }
  }

  if (this.type === 'boolean' && typeof value !== 'boolean') {
    throw new Error(`${this.key} must be a boolean`);
  }

  return true;
};

// Static method to get configuration value
configurationSchema.statics.getValue = async function(key, defaultValue = null) {
  const config = await this.findOne({ key });
  return config ? config.value : defaultValue;
};

// Static method to set configuration value
configurationSchema.statics.setValue = async function(key, value, userId) {
  const config = await this.findOne({ key });

  if (!config) {
    throw new Error(`Configuration key '${key}' not found`);
  }

  // Validate the value
  config.validateValue(value);

  config.value = value;
  config.lastModifiedBy = userId;

  await config.save();
  return config;
};

// Static method to get all configurations by category
configurationSchema.statics.getByCategory = async function(category, includePrivate = false) {
  const query = { category };
  if (!includePrivate) {
    query.isPublic = true;
  }

  return this.find(query).sort({ key: 1 });
};

// Static method to get public configurations
configurationSchema.statics.getPublicConfigs = async function() {
  return this.find({ isPublic: true }).select('key value type description');
};

// Static method to initialize default configurations
configurationSchema.statics.initializeDefaults = async function() {
  const defaults = [
    {
      key: 'system.maintenance_mode',
      value: false,
      type: 'boolean',
      category: 'system',
      description: 'Enable maintenance mode to disable user access',
      defaultValue: false,
      requiresRestart: false,
    },
    {
      key: 'system.max_file_size',
      value: 10 * 1024 * 1024, // 10MB
      type: 'number',
      category: 'file_upload',
      description: 'Maximum file upload size in bytes',
      defaultValue: 10 * 1024 * 1024,
      validation: { min: 1024, max: 100 * 1024 * 1024 },
    },
    {
      key: 'rate_limiting.api_requests_per_hour',
      value: 1000,
      type: 'number',
      category: 'rate_limiting',
      description: 'Maximum API requests per hour per user',
      defaultValue: 1000,
      validation: { min: 10, max: 10000 },
    },
    {
      key: 'notification.email_enabled',
      value: true,
      type: 'boolean',
      category: 'notification',
      description: 'Enable email notifications',
      defaultValue: true,
    },
    {
      key: 'payment.chapa_enabled',
      value: true,
      type: 'boolean',
      category: 'payment',
      description: 'Enable Chapa payment integration',
      defaultValue: true,
    },
    {
      key: 'security.session_timeout',
      value: 24 * 60 * 60 * 1000, // 24 hours
      type: 'number',
      category: 'security',
      description: 'Session timeout in milliseconds',
      defaultValue: 24 * 60 * 60 * 1000,
      validation: { min: 60 * 1000, max: 30 * 24 * 60 * 60 * 1000 },
    },
    {
      key: 'feature_flags.emergency_services',
      value: true,
      type: 'boolean',
      category: 'feature_flags',
      description: 'Enable emergency services feature',
      defaultValue: true,
    },
    {
      key: 'compliance.gdpr_enabled',
      value: true,
      type: 'boolean',
      category: 'compliance',
      description: 'Enable GDPR compliance features',
      defaultValue: true,
    },
  ];

  for (const config of defaults) {
    const existing = await this.findOne({ key: config.key });
    if (!existing) {
      await this.create({
        ...config,
        lastModifiedBy: null, // System initialized
      });
    }
  }
};

module.exports = mongoose.model('Configuration', configurationSchema);
