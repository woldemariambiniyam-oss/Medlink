const express = require('express');
const { body, param, query } = require('express-validator');
const {
  createPrescription,
  getPrescription,
  getPatientPrescriptions,
  getDoctorPrescriptions,
  fillPrescription,
  cancelPrescription,
  searchMedicines,
  getPharmacyInventory,
  getPrescriptionPDF,
} = require('../controllers/prescriptionController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// Authentication middleware for all routes
router.use(authenticateToken);

// POST /api/prescriptions - Create prescription (doctors only)
const createPrescriptionValidation = [
  body('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  body('patientId').isMongoId().withMessage('Invalid patient ID'),
  body('medications').isArray({ min: 1 }).withMessage('At least one medication required'),
  body('medications.*.medicineId').isMongoId().withMessage('Invalid medicine ID'),
  body('medications.*.name').notEmpty().withMessage('Medicine name required'),
  body('medications.*.dosage').notEmpty().withMessage('Dosage required'),
  body('medications.*.frequency').notEmpty().withMessage('Frequency required'),
  body('medications.*.duration').notEmpty().withMessage('Duration required'),
  body('medications.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be positive'),
  body('expiryDate').isISO8601().withMessage('Invalid expiry date'),
  body('instructions').optional().isLength({ max: 1000 }).withMessage('Instructions too long'),
];
router.post('/', authorizeRoles('doctor'), createPrescriptionValidation, createPrescription);

// GET /api/prescriptions/:id - Get prescription by ID
router.get('/:id', [
  param('id').isMongoId().withMessage('Invalid prescription ID'),
], getPrescription);

// GET /api/prescriptions/patient/:patientId - Get patient prescriptions
router.get('/patient/:patientId', [
  param('patientId').isMongoId().withMessage('Invalid patient ID'),
  query('status').optional().isIn(['active', 'filled', 'expired', 'cancelled']).withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Invalid limit'),
], getPatientPrescriptions);

// GET /api/prescriptions/doctor/:doctorId - Get doctor prescriptions
router.get('/doctor/:doctorId', [
  param('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  query('status').optional().isIn(['active', 'filled', 'expired', 'cancelled']).withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Invalid limit'),
], getDoctorPrescriptions);

// PUT /api/prescriptions/:id/fill - Fill prescription (pharmacies only)
const fillPrescriptionValidation = [
  param('id').isMongoId().withMessage('Invalid prescription ID'),
  body('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  body('pharmacistId').isMongoId().withMessage('Invalid pharmacist ID'),
];
router.put('/:id/fill', authorizeRoles('pharmacy'), fillPrescriptionValidation, fillPrescription);

// PUT /api/prescriptions/:id/cancel - Cancel prescription (doctors only)
const cancelPrescriptionValidation = [
  param('id').isMongoId().withMessage('Invalid prescription ID'),
  body('reason').optional().notEmpty().withMessage('Cancellation reason required'),
];
router.put('/:id/cancel', authorizeRoles('doctor'), cancelPrescriptionValidation, cancelPrescription);

// GET /api/prescriptions/medicines/search - Search medicines
router.get('/medicines/search', [
  query('query').optional().notEmpty().withMessage('Search query cannot be empty'),
  query('category').optional().isIn([
    'analgesics', 'antibiotics', 'antivirals', 'antifungals', 'antihypertensives',
    'antidiabetics', 'cardiovascular', 'respiratory', 'gastrointestinal', 'neurological',
    'psychiatric', 'hormonal', 'vitamins_supplements', 'vaccines', 'topical', 'other'
  ]).withMessage('Invalid category'),
  query('requiresPrescription').optional().isIn(['true', 'false']).withMessage('Invalid prescription requirement'),
], searchMedicines);

// GET /api/prescriptions/inventory/:pharmacyId - Get pharmacy inventory
router.get('/inventory/:pharmacyId', [
  param('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  query('medicineId').optional().isMongoId().withMessage('Invalid medicine ID'),
], getPharmacyInventory);

// GET /api/prescriptions/:id/pdf - Get prescription PDF
router.get('/:id/pdf', [
  param('id').isMongoId().withMessage('Invalid prescription ID'),
], getPrescriptionPDF);

module.exports = router;
