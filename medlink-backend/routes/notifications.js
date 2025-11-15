const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getUserNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  archiveNotification,
  deleteNotification,
  getNotificationSettings,
  updateNotificationSettings,
  registerDevice,
  unregisterDevice,
  sendTestNotification,
  createSystemNotification,
  getNotificationStats,
} = require('../controllers/notificationController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// All notification routes require authentication
router.use(authenticateToken);

// User notification routes
router.get('/', [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('status').optional().isIn(['unread', 'read', 'archived']).withMessage('Invalid status'),
  query('archived').optional().isBoolean().withMessage('Archived must be boolean'),
], getUserNotifications);

router.get('/unread-count', getUnreadCount);

router.put('/:id/read', [
  param('id').isMongoId().withMessage('Invalid notification ID'),
], markAsRead);

router.put('/mark-all-read', markAllAsRead);

router.put('/:id/archive', [
  param('id').isMongoId().withMessage('Invalid notification ID'),
], archiveNotification);

router.delete('/:id', [
  param('id').isMongoId().withMessage('Invalid notification ID'),
], deleteNotification);

// Notification settings routes
router.get('/settings', getNotificationSettings);

router.put('/settings', [
  body('global.enabled').optional().isBoolean().withMessage('Global enabled must be boolean'),
  body('global.quietHours.enabled').optional().isBoolean().withMessage('Quiet hours enabled must be boolean'),
  body('global.quietHours.start').optional().matches(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid start time format (HH:MM)'),
  body('global.quietHours.end').optional().matches(/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid end time format (HH:MM)'),
  body('channels.inApp.enabled').optional().isBoolean().withMessage('In-app enabled must be boolean'),
  body('channels.push.enabled').optional().isBoolean().withMessage('Push enabled must be boolean'),
  body('channels.email.enabled').optional().isBoolean().withMessage('Email enabled must be boolean'),
  body('channels.sms.enabled').optional().isBoolean().withMessage('SMS enabled must be boolean'),
], updateNotificationSettings);

// Device registration routes
router.post('/devices/register', [
  body('token').notEmpty().withMessage('Device token is required'),
  body('deviceType').isIn(['ios', 'android', 'web']).withMessage('Invalid device type'),
], registerDevice);

router.post('/devices/unregister', [
  body('token').notEmpty().withMessage('Device token is required'),
], unregisterDevice);

// Test notification
router.post('/test', sendTestNotification);

// Admin routes
router.post('/admin/system', authorizeRoles('admin'), [
  body('recipientIds').isArray({ min: 1 }).withMessage('At least one recipient ID required'),
  body('recipientIds.*').isMongoId().withMessage('Invalid recipient ID'),
  body('type').optional().isIn([
    'appointment_reminder', 'appointment_confirmed', 'appointment_cancelled',
    'prescription_ready', 'payment_successful', 'emergency_alert',
    'pharmacy_order_ready', 'system_announcement', 'other'
  ]).withMessage('Invalid notification type'),
  body('title').notEmpty().withMessage('Title is required').isLength({ max: 200 }).withMessage('Title too long'),
  body('message').notEmpty().withMessage('Message is required').isLength({ max: 1000 }).withMessage('Message too long'),
  body('channels').optional().isArray().withMessage('Channels must be an array'),
  body('channels.*').isIn(['in_app', 'push', 'email', 'sms']).withMessage('Invalid channel'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']).withMessage('Invalid priority'),
  body('scheduledFor').optional().isISO8601().withMessage('Invalid scheduled time'),
], createSystemNotification);

router.get('/admin/stats', authorizeRoles('admin'), [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getNotificationStats);

module.exports = router;
