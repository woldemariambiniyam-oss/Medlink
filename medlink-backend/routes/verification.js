const express = require('express');
const { body, param, query } = require('express-validator');
const {
  submitVerificationRequest,
  getUserVerificationRequests,
  getPendingVerificationRequests,
  assignVerificationRequest,
  reviewVerificationRequest,
  getComplianceReports,
  getVerificationRequestDetails,
} = require('../controllers/verificationController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// All verification routes require authentication
router.use(authenticateToken);

// Submit verification request
router.post('/request', [
  body('verificationType').isIn(['license', 'certification', 'registration', 'accreditation']).withMessage('Invalid verification type'),
  body('documents').isArray({ min: 1 }).withMessage('At least one document required'),
  body('documents.*.fileId').isMongoId().withMessage('Invalid file ID'),
  body('documents.*.documentType').isIn([
    'medical_license', 'business_license', 'pharmacy_license',
    'certification', 'diploma', 'registration_certificate',
    'insurance_certificate', 'tax_certificate', 'other'
  ]).withMessage('Invalid document type'),
  body('personalInfo.fullName').optional().isLength({ min: 2, max: 100 }).withMessage('Invalid full name'),
  body('personalInfo.dateOfBirth').optional().isISO8601().withMessage('Invalid date of birth'),
  body('personalInfo.nationalId').optional().isLength({ min: 5, max: 20 }).withMessage('Invalid national ID'),
  body('professionalInfo.licenseNumber').optional().isLength({ min: 5, max: 50 }).withMessage('Invalid license number'),
  body('professionalInfo.issuingAuthority').optional().isLength({ min: 2, max: 100 }).withMessage('Invalid issuing authority'),
  body('professionalInfo.issueDate').optional().isISO8601().withMessage('Invalid issue date'),
  body('professionalInfo.expiryDate').optional().isISO8601().withMessage('Invalid expiry date'),
  body('businessInfo.businessName').optional().isLength({ min: 2, max: 100 }).withMessage('Invalid business name'),
  body('businessInfo.registrationNumber').optional().isLength({ min: 5, max: 50 }).withMessage('Invalid registration number'),
], submitVerificationRequest);

// Get user's verification requests
router.get('/requests', getUserVerificationRequests);

// Get verification request details
router.get('/requests/:id', [
  param('id').isMongoId().withMessage('Invalid request ID'),
], getVerificationRequestDetails);

// EFDA routes - Get pending verification requests
router.get('/pending', authorizeRoles('efda'), [
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('userType').optional().isIn(['doctor', 'pharmacy']).withMessage('Invalid user type'),
  query('priority').optional().isIn(['low', 'medium', 'high', 'urgent']).withMessage('Invalid priority'),
], getPendingVerificationRequests);

// EFDA routes - Assign verification request
router.put('/requests/:id/assign', authorizeRoles('efda'), [
  param('id').isMongoId().withMessage('Invalid request ID'),
], assignVerificationRequest);

// EFDA routes - Review verification request
router.put('/requests/:id/review', authorizeRoles('efda'), [
  param('id').isMongoId().withMessage('Invalid request ID'),
  body('action').isIn(['approve', 'reject', 'request_changes']).withMessage('Invalid action'),
  body('notes').optional().isLength({ max: 1000 }).withMessage('Notes too long'),
  body('rejectionReason').optional().isLength({ max: 500 }).withMessage('Rejection reason too long'),
  body('requiredChanges').optional().isArray().withMessage('Required changes must be an array'),
  body('requiredChanges.*.field').optional().isString().withMessage('Invalid field'),
  body('requiredChanges.*.reason').optional().isString().withMessage('Invalid reason'),
], reviewVerificationRequest);

// EFDA/Admin routes - Get compliance reports
router.get('/compliance-reports', authorizeRoles('efda', 'admin'), [
  query('period').optional().isIn(['7d', '30d', '90d']).withMessage('Invalid period'),
  query('regulation').optional().isString().withMessage('Invalid regulation'),
], getComplianceReports);

module.exports = router;
