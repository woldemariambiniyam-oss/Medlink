const express = require('express');
const { query } = require('express-validator');
const {
  getDashboardOverview,
  getUserActivityAnalytics,
  getAppointmentAnalytics,
  getPharmacyAnalytics,
  getEmergencyAnalytics,
  getPaymentAnalytics,
  getDoctorPerformanceAnalytics,
} = require('../controllers/analyticsController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// All analytics routes require authentication and admin role
router.use(authenticateToken);
router.use(authorizeRoles('admin'));

// Dashboard overview
router.get('/dashboard', [
  query('period').optional().isIn(['7d', '30d', '90d', '1y']).withMessage('Invalid period'),
], getDashboardOverview);

// User activity analytics
router.get('/users/activity', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  query('groupBy').optional().isIn(['day', 'month', 'year']).withMessage('Invalid group by'),
], getUserActivityAnalytics);

// Appointment analytics
router.get('/appointments', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  query('doctorId').optional().isMongoId().withMessage('Invalid doctor ID'),
], getAppointmentAnalytics);

// Pharmacy analytics
router.get('/pharmacy', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  query('pharmacyId').optional().isMongoId().withMessage('Invalid pharmacy ID'),
], getPharmacyAnalytics);

// Emergency analytics
router.get('/emergency', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getEmergencyAnalytics);

// Payment analytics
router.get('/payments', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
], getPaymentAnalytics);

// Doctor performance analytics
router.get('/doctors/performance', [
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
  query('doctorId').optional().isMongoId().withMessage('Invalid doctor ID'),
], getDoctorPerformanceAnalytics);

module.exports = router;
