const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getAuditLogs,
  getSecurityDashboard,
  createGDPRRequest,
  getUserGDPRRequests,
  getAllGDPRRequests,
  processGDPRRequest,
  exportUserData,
  deleteUserData,
  getDataRetentionPolicies,
  createDataRetentionPolicy,
  updateDataRetentionPolicy,
} = require('../controllers/securityController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');
const { auditLogger, sensitiveOperationLimiter } = require('../middleware/securityMiddleware');

const router = express.Router();

// All security routes require authentication
router.use(authenticateToken);

// Audit logs (Admin only)
router.get('/audit-logs', authorizeRoles('admin'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('userId').optional().isMongoId().withMessage('Invalid user ID'),
  query('action').optional().isString().withMessage('Invalid action'),
  query('resource').optional().isString().withMessage('Invalid resource'),
  query('riskLevel').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid risk level'),
  query('status').optional().isIn(['success', 'failure', 'warning']).withMessage('Invalid status'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getAuditLogs);

// Security dashboard (Admin only)
router.get('/dashboard', authorizeRoles('admin'), [
  query('period').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid period'),
], getSecurityDashboard);

// GDPR routes
router.post('/gdpr/request', [
  body('requestType').isIn([
    'data_access', 'data_rectification', 'data_erasure', 'data_portability',
    'restrict_processing', 'object_processing', 'automated_decision_making'
  ]).withMessage('Invalid request type'),
  body('requestDetails').optional().isLength({ max: 1000 }).withMessage('Request details too long'),
  body('dataScope.includePersonalData').optional().isBoolean().withMessage('Invalid personal data scope'),
  body('dataScope.includeMedicalData').optional().isBoolean().withMessage('Invalid medical data scope'),
  body('dataScope.includePaymentData').optional().isBoolean().withMessage('Invalid payment data scope'),
  body('dataScope.includeCommunicationData').optional().isBoolean().withMessage('Invalid communication data scope'),
  body('dataScope.dateRange.startDate').optional().isISO8601().withMessage('Invalid start date'),
  body('dataScope.dateRange.endDate').optional().isISO8601().withMessage('Invalid end date'),
  body('verificationMethod').isIn(['identity_document', 'email_verification', 'phone_verification', 'in_person']).withMessage('Invalid verification method'),
], auditLogger('gdpr_request', 'gdpr'), createGDPRRequest);

router.get('/gdpr/requests', getUserGDPRRequests);

router.post('/gdpr/export', sensitiveOperationLimiter(), [
  body('dataScope.includePersonalData').optional().isBoolean().withMessage('Invalid personal data scope'),
  body('dataScope.includeMedicalData').optional().isBoolean().withMessage('Invalid medical data scope'),
  body('dataScope.includePaymentData').optional().isBoolean().withMessage('Invalid payment data scope'),
  body('dataScope.includeCommunicationData').optional().isBoolean().withMessage('Invalid communication data scope'),
  body('dataScope.dateRange.startDate').optional().isISO8601().withMessage('Invalid start date'),
  body('dataScope.dateRange.endDate').optional().isISO8601().withMessage('Invalid end date'),
], auditLogger('data_export', 'gdpr'), exportUserData);

router.delete('/gdpr/data', sensitiveOperationLimiter(1, 24 * 60 * 60 * 1000), // Once per day
  auditLogger('data_deletion', 'gdpr'), deleteUserData);

// Admin GDPR routes
router.get('/admin/gdpr/requests', authorizeRoles('admin'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('status').optional().isIn(['pending', 'in_progress', 'completed', 'rejected', 'cancelled']).withMessage('Invalid status'),
  query('requestType').optional().isString().withMessage('Invalid request type'),
], getAllGDPRRequests);

router.put('/admin/gdpr/requests/:id', authorizeRoles('admin'), [
  param('id').isMongoId().withMessage('Invalid request ID'),
  body('action').isIn(['assign', 'complete', 'reject']).withMessage('Invalid action'),
  body('notes').optional().isString().withMessage('Invalid notes'),
  body('rejectionReason').optional().isString().withMessage('Invalid rejection reason'),
], auditLogger('admin_action', 'gdpr'), processGDPRRequest);

// Data retention policies
router.get('/retention-policies', getDataRetentionPolicies);

// Admin data retention routes
router.post('/admin/retention-policies', authorizeRoles('admin'), [
  body('name').notEmpty().withMessage('Name is required'),
  body('description').notEmpty().withMessage('Description is required'),
  body('dataType').isIn([
    'user_data', 'medical_records', 'payment_data', 'audit_logs',
    'notifications', 'files', 'emergency_data', 'analytics_data'
  ]).withMessage('Invalid data type'),
  body('retentionPeriod').isInt({ min: 1 }).withMessage('Invalid retention period'),
  body('retentionUnit').isIn(['days', 'months', 'years']).withMessage('Invalid retention unit'),
  body('legalBasis').isIn(['consent', 'contract', 'legal_obligation', 'legitimate_interest', 'gdpr']).withMessage('Invalid legal basis'),
  body('applicableRegions').isArray().withMessage('Applicable regions must be an array'),
  body('autoDelete').optional().isBoolean().withMessage('Auto delete must be boolean'),
], auditLogger('admin_action', 'security'), createDataRetentionPolicy);

router.put('/admin/retention-policies/:id', authorizeRoles('admin'), [
  param('id').isMongoId().withMessage('Invalid policy ID'),
], auditLogger('admin_action', 'security'), updateDataRetentionPolicy);

module.exports = router;
