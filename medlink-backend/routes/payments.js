const express = require('express');
const { body, param, query } = require('express-validator');
const {
  initializeAppointmentPayment,
  initializePharmacyPayment,
  handleChapaWebhook,
  verifyPayment,
  getUserPayments,
  processRefund,
} = require('../controllers/paymentController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// All payment routes require authentication
router.use(authenticateToken);

// Initialize payment for appointment
router.post('/appointments/:appointmentId/initialize', [
  param('appointmentId').isMongoId().withMessage('Invalid appointment ID'),
], initializeAppointmentPayment);

// Initialize payment for pharmacy order
router.post('/pharmacy/:orderId/initialize', [
  param('orderId').isMongoId().withMessage('Invalid order ID'),
], initializePharmacyPayment);

// Verify payment status
router.get('/verify/:txRef', [
  param('txRef').notEmpty().withMessage('Transaction reference is required'),
], verifyPayment);

// Get user payments
router.get('/my-payments', [
  query('status').optional().isIn(['pending', 'processing', 'completed', 'failed', 'cancelled', 'refunded', 'partially_refunded']).withMessage('Invalid status'),
  query('orderType').optional().isIn(['appointment', 'pharmacy_order', 'subscription', 'other']).withMessage('Invalid order type'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
], getUserPayments);

// Process refund (admin or payment owner)
router.post('/:id/refund', [
  param('id').isMongoId().withMessage('Invalid payment ID'),
  body('amount').optional().isFloat({ min: 0 }).withMessage('Invalid refund amount'),
  body('reason').notEmpty().withMessage('Refund reason is required').isLength({ max: 500 }).withMessage('Reason too long'),
], processRefund);

// Chapa webhook (no authentication required for webhooks)
router.post('/chapa/webhook', handleChapaWebhook);

module.exports = router;
