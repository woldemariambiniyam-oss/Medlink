const express = require('express');
const { body, param, query } = require('express-validator');
const {
  getAvailability,
  bookAppointment,
  rescheduleAppointment,
  cancelAppointment,
  getPatientAppointments,
  getDoctorAppointments,
} = require('../controllers/appointmentController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// Authentication middleware for all routes
router.use(authenticateToken);

// GET /api/appointments/availability/:doctorId - Get doctor availability
router.get('/availability/:doctorId', [
  param('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  query('date').optional().isISO8601().withMessage('Invalid date format'),
], getAvailability);

// POST /api/appointments - Book appointment
const bookAppointmentValidation = [
  body('patientId').isMongoId().withMessage('Invalid patient ID'),
  body('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  body('date').isISO8601().withMessage('Invalid date format'),
  body('time').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid time format (HH:MM)'),
  body('duration').optional().isInt({ min: 15, max: 120 }).withMessage('Duration must be between 15-120 minutes'),
  body('type').optional().isIn(['in-person', 'virtual']).withMessage('Invalid appointment type'),
  body('notes').optional().isLength({ max: 1000 }).withMessage('Notes too long'),
];
router.post('/', bookAppointmentValidation, bookAppointment);

// PUT /api/appointments/:id/reschedule - Reschedule appointment
const rescheduleValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID'),
  body('date').isISO8601().withMessage('Invalid date format'),
  body('time').matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/).withMessage('Invalid time format (HH:MM)'),
  body('duration').optional().isInt({ min: 15, max: 120 }).withMessage('Duration must be between 15-120 minutes'),
  body('notes').optional().isLength({ max: 1000 }).withMessage('Notes too long'),
];
router.put('/:id/reschedule', rescheduleValidation, rescheduleAppointment);

// PUT /api/appointments/:id/cancel - Cancel appointment
const cancelValidation = [
  param('id').isMongoId().withMessage('Invalid appointment ID'),
  body('reason').optional().notEmpty().withMessage('Cancellation reason is required'),
];
router.put('/:id/cancel', cancelValidation, cancelAppointment);

// GET /api/appointments/patient/:patientId - Get patient appointments
router.get('/patient/:patientId', [
  param('patientId').isMongoId().withMessage('Invalid patient ID'),
  query('status').optional().isIn(['pending', 'confirmed', 'completed', 'cancelled', 'rescheduled']).withMessage('Invalid status'),
  query('dateFrom').optional().isISO8601().withMessage('Invalid date format'),
  query('dateTo').optional().isISO8601().withMessage('Invalid date format'),
], getPatientAppointments);

// GET /api/appointments/doctor/:doctorId - Get doctor appointments
router.get('/doctor/:doctorId', [
  param('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  query('status').optional().isIn(['pending', 'confirmed', 'completed', 'cancelled', 'rescheduled']).withMessage('Invalid status'),
  query('dateFrom').optional().isISO8601().withMessage('Invalid date format'),
  query('dateTo').optional().isISO8601().withMessage('Invalid date format'),
], getDoctorAppointments);

module.exports = router;
