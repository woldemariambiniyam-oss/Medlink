const crypto = require('crypto');
const AuditLog = require('../models/AuditLog');

// Rate limiting for sensitive operations
const sensitiveOperationLimiter = (maxRequests = 5, windowMs = 15 * 60 * 1000) => {
  const requests = new Map();

  return (req, res, next) => {
    const key = `${req.user._id}-${req.route.path}`;
    const now = Date.now();
    const windowStart = now - windowMs;

    if (!requests.has(key)) {
      requests.set(key, []);
    }

    const userRequests = requests.get(key);
    const validRequests = userRequests.filter(time => time > windowStart);

    if (validRequests.length >= maxRequests) {
      // Log security incident
      AuditLog.logActivity({
        userId: req.user._id,
        action: 'suspicious_activity',
        resource: 'security',
        details: {
          type: 'rate_limit_exceeded',
          endpoint: req.route.path,
          attempts: validRequests.length,
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        riskLevel: 'high',
        status: 'failure',
      });

      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please try again later.',
      });
    }

    validRequests.push(now);
    requests.set(key, validRequests);

    next();
  };
};

// IP-based security checks
const ipSecurityCheck = (req, res, next) => {
  const clientIP = req.ip || req.connection.remoteAddress;
  const suspiciousIPs = process.env.SUSPICIOUS_IPS ? process.env.SUSPICIOUS_IPS.split(',') : [];

  if (suspiciousIPs.includes(clientIP)) {
    AuditLog.logActivity({
      userId: req.user ? req.user._id : null,
      action: 'security_incident',
      resource: 'security',
      details: {
        type: 'suspicious_ip',
        ip: clientIP,
      },
      ipAddress: clientIP,
      userAgent: req.get('User-Agent'),
      riskLevel: 'critical',
      status: 'failure',
    });

    return res.status(403).json({
      success: false,
      message: 'Access denied from this location.',
    });
  }

  next();
};

// Data sanitization middleware
const sanitizeInput = (req, res, next) => {
  const sanitize = (obj) => {
    for (let key in obj) {
      if (typeof obj[key] === 'string') {
        // Remove potential XSS vectors
        obj[key] = obj[key]
          .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
          .replace(/<[^>]*>/g, '')
          .trim();
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitize(obj[key]);
      }
    }
  };

  if (req.body) sanitize(req.body);
  if (req.query) sanitize(req.query);
  if (req.params) sanitize(req.params);

  next();
};

// Encryption utilities
const encryption = {
  algorithm: 'aes-256-gcm',
  keyLength: 32,
  ivLength: 16,

  // Generate encryption key
  generateKey() {
    return crypto.randomBytes(this.keyLength);
  },

  // Encrypt data
  encrypt(text, key) {
    const iv = crypto.randomBytes(this.ivLength);
    const cipher = crypto.createCipher(this.algorithm, key);
    cipher.setAAD(Buffer.from('medlink-aad'));

    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    return {
      encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
    };
  },

  // Decrypt data
  decrypt(encryptedData, key) {
    const decipher = crypto.createDecipher(this.algorithm, key);
    decipher.setAAD(Buffer.from('medlink-aad'));
    decipher.setAuthTag(Buffer.from(encryptedData.authTag, 'hex'));

    let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  },
};

// CSRF protection
const csrfProtection = (req, res, next) => {
  const token = req.headers['x-csrf-token'] || req.body._csrf;

  if (!token) {
    return res.status(403).json({
      success: false,
      message: 'CSRF token missing',
    });
  }

  // Verify token (implement proper CSRF token verification)
  // For now, just check if token exists
  next();
};

// Security headers middleware
const securityHeaders = (req, res, next) => {
  // Prevent clickjacking
  res.setHeader('X-Frame-Options', 'DENY');

  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Enable XSS protection
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // Referrer policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Content Security Policy
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; '));

  // HSTS
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  next();
};

// Session security
const sessionSecurity = (req, res, next) => {
  if (req.session) {
    // Regenerate session ID periodically
    if (!req.session.createdAt) {
      req.session.createdAt = Date.now();
    }

    const sessionAge = Date.now() - req.session.createdAt;
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours

    if (sessionAge > maxAge) {
      req.session.regenerate((err) => {
        if (err) {
          console.error('Session regeneration error:', err);
          return next();
        }
        req.session.createdAt = Date.now();
        next();
      });
      return;
    }
  }

  next();
};

// Audit logging middleware
const auditLogger = (action, resource) => {
  return async (req, res, next) => {
    const startTime = Date.now();

    // Store original response methods
    const originalSend = res.send;
    const originalJson = res.json;

    let responseData = null;
    let statusCode = 200;

    // Override response methods to capture data
    res.send = function(data) {
      responseData = data;
      return originalSend.call(this, data);
    };

    res.json = function(data) {
      responseData = data;
      return originalJson.call(this, data);
    };

    // Capture status code
    const originalStatus = res.status;
    res.status = function(code) {
      statusCode = code;
      return originalStatus.call(this, code);
    };

    res.on('finish', async () => {
      const duration = Date.now() - startTime;

      // Determine risk level based on response
      let riskLevel = 'low';
      if (statusCode >= 400 && statusCode < 500) riskLevel = 'medium';
      if (statusCode >= 500) riskLevel = 'high';

      // Log the activity
      await AuditLog.logActivity({
        userId: req.user ? req.user._id : null,
        action,
        resource,
        resourceId: req.params.id || req.body.id,
        details: {
          method: req.method,
          url: req.originalUrl,
          statusCode,
          duration,
          userAgent: req.get('User-Agent'),
          responseSize: responseData ? JSON.stringify(responseData).length : 0,
        },
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        riskLevel,
        status: statusCode >= 400 ? 'failure' : 'success',
      });
    });

    next();
  };
};

// Data masking utility
const dataMasker = {
  // Mask sensitive data for logging
  maskSensitiveData(data) {
    const masked = { ...data };

    // Mask credit card numbers
    if (masked.cardNumber) {
      masked.cardNumber = this.maskCardNumber(masked.cardNumber);
    }

    // Mask passwords
    if (masked.password) {
      masked.password = '***MASKED***';
    }

    // Mask email addresses
    if (masked.email) {
      masked.email = this.maskEmail(masked.email);
    }

    // Mask phone numbers
    if (masked.phone) {
      masked.phone = this.maskPhone(masked.phone);
    }

    return masked;
  },

  maskCardNumber(cardNumber) {
    if (!cardNumber || cardNumber.length < 4) return '****';
    return '****-****-****-' + cardNumber.slice(-4);
  },

  maskEmail(email) {
    if (!email) return '';
    const [local, domain] = email.split('@');
    const maskedLocal = local.charAt(0) + '*'.repeat(local.length - 2) + local.charAt(local.length - 1);
    return `${maskedLocal}@${domain}`;
  },

  maskPhone(phone) {
    if (!phone) return '';
    return phone.replace(/(\d{3})\d{4}(\d{3})/, '$1****$2');
  },
};

module.exports = {
  sensitiveOperationLimiter,
  ipSecurityCheck,
  sanitizeInput,
  encryption,
  csrfProtection,
  securityHeaders,
  sessionSecurity,
  auditLogger,
  dataMasker,
};
