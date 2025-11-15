const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getAdminDashboard,
  getUsers,
  updateUserStatus,
  updateUserRole,
  getSystemLogs,
  resolveSystemLog,
  getSystemConfig,
  updateSystemConfig,
  getAdminActions,
  bulkUserAction,
  setMaintenanceMode,
} = require('../controllers/adminController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// All admin routes require authentication and admin role
router.use(authenticateToken);
router.use(authorizeRoles('admin'));

// Dashboard
router.get('/dashboard', getAdminDashboard);

// User management
router.get('/users', [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('role').optional().isIn(['patient', 'doctor', 'pharmacy', 'admin', 'efda']).withMessage('Invalid role'),
  query('status').optional().isIn(['active', 'inactive']).withMessage('Invalid status'),
  query('search').optional().isString().withMessage('Invalid search query'),
  query('sortBy').optional().isIn(['createdAt', 'lastLogin', 'profile.firstName']).withMessage('Invalid sort field'),
  query('sortOrder').optional().isIn(['asc', 'desc']).withMessage('Invalid sort order'),
], getUsers);

router.put('/users/:id/status', [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('isActive').isBoolean().withMessage('isActive must be boolean'),
  body('reason').optional().isLength({ max: 500 }).withMessage('Reason too long'),
], updateUserStatus);

router.put('/users/:id/role', [
  param('id').isMongoId().withMessage('Invalid user ID'),
  body('role').isIn(['patient', 'doctor', 'pharmacy', 'admin', 'efda']).withMessage('Invalid role'),
  body('reason').optional().isLength({ max: 500 }).withMessage('Reason too long'),
], updateUserRole);

router.post('/users/bulk-action', [
  body('userIds').isArray({ min: 1 }).withMessage('At least one user ID required'),
  body('userIds.*').isMongoId().withMessage('Invalid user ID'),
  body('action').isIn(['activate', 'suspend', 'delete']).withMessage('Invalid action'),
  body('reason').optional().isLength({ max: 500 }).withMessage('Reason too long'),
], bulkUserAction);

// System logs
router.get('/logs', [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('level').optional().isIn(['info', 'warning', 'error', 'critical']).withMessage('Invalid level'),
  query('category').optional().isString().withMessage('Invalid category'),
  query('source').optional().isString().withMessage('Invalid source'),
  query('resolved').optional().isIn(['true', 'false']).withMessage('Invalid resolved value'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getSystemLogs);

router.put('/logs/:id/resolve', [
  param('id').isMongoId().withMessage('Invalid log ID'),
  body('resolution').notEmpty().withMessage('Resolution is required').isLength({ max: 1000 }).withMessage('Resolution too long'),
], resolveSystemLog);

// System configuration
router.get('/config', getSystemConfig);

router.put('/config', [
  body('key').notEmpty().withMessage('Configuration key is required'),
  body('value').exists().withMessage('Configuration value is required'),
], updateSystemConfig);

// Admin actions audit trail
router.get('/actions', [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('adminId').optional().isMongoId().withMessage('Invalid admin ID'),
  query('action').optional().isString().withMessage('Invalid action'),
  query('riskLevel').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid risk level'),
  query('status').optional().isIn(['success', 'failure', 'pending', 'cancelled']).withMessage('Invalid status'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getAdminActions);

// System maintenance
router.put('/maintenance', [
  body('enabled').isBoolean().withMessage('Enabled must be boolean'),
  body('message').optional().isLength({ max: 1000 }).withMessage('Message too long'),
], setMaintenanceMode);

module.exports = router;
