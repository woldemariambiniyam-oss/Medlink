const express = require('express');
const { body, param, query } = require('express-validator');
const {
  createEmergencyAlert,
  getEmergencyAlert,
  getPatientAlerts,
  updateAlertStatus,
  resolveAlert,
  getNearbyHospitals,
  createEmergencyContact,
  getEmergencyContacts,
} = require('../controllers/emergencyController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// Authentication required for all routes
router.use(authenticateToken);

// Emergency alert routes
const createAlertValidation = [
  body('alertType').isIn([
    'medical_emergency', 'accident', 'heart_attack', 'stroke', 'breathing_difficulty',
    'severe_pain', 'unconscious', 'poisoning', 'allergic_reaction', 'other'
  ]).withMessage('Invalid alert type'),
  body('severity').isIn(['low', 'medium', 'high', 'critical']).withMessage('Invalid severity'),
  body('description').notEmpty().withMessage('Description is required').isLength({ max: 500 }).withMessage('Description too long'),
  body('latitude').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('longitude').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  body('address.street').optional().notEmpty().withMessage('Street address required'),
  body('address.city').optional().notEmpty().withMessage('City required'),
];
router.post('/alerts', createAlertValidation, createEmergencyAlert);

router.get('/alerts/:id', [
  param('id').isMongoId().withMessage('Invalid alert ID'),
], getEmergencyAlert);

router.get('/alerts', [
  query('status').optional().isIn([
    'pending', 'dispatched', 'en_route', 'on_scene', 'transporting', 'delivered', 'cancelled'
  ]).withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
], getPatientAlerts);

const updateAlertValidation = [
  param('id').isMongoId().withMessage('Invalid alert ID'),
  body('status').isIn([
    'pending', 'dispatched', 'en_route', 'on_scene', 'transporting', 'delivered', 'cancelled'
  ]).withMessage('Invalid status'),
  body('responderNotes').optional().isLength({ max: 500 }).withMessage('Notes too long'),
  body('vitalSigns.bloodPressure').optional().notEmpty().withMessage('Blood pressure required'),
  body('vitalSigns.heartRate').optional().isInt({ min: 1, max: 300 }).withMessage('Invalid heart rate'),
  body('vitalSigns.temperature').optional().isFloat({ min: 20, max: 50 }).withMessage('Invalid temperature'),
  body('vitalSigns.oxygenSaturation').optional().isInt({ min: 0, max: 100 }).withMessage('Invalid oxygen saturation'),
  body('assignedAmbulance.vehicleNumber').optional().notEmpty().withMessage('Vehicle number required'),
  body('eta').optional().isISO8601().withMessage('Invalid ETA'),
];
router.put('/alerts/:id/status', authorizeRoles('emergency'), updateAlertValidation, updateAlertStatus);

const resolveAlertValidation = [
  param('id').isMongoId().withMessage('Invalid alert ID'),
  body('outcome').isIn([
    'resolved', 'transported', 'refused_care', 'false_alarm', 'other'
  ]).withMessage('Invalid outcome'),
  body('destination.hospitalId').optional().isMongoId().withMessage('Invalid hospital ID'),
  body('destination.name').optional().notEmpty().withMessage('Destination name required'),
  body('dischargeNotes').optional().isLength({ max: 1000 }).withMessage('Notes too long'),
];
router.put('/alerts/:id/resolve', authorizeRoles('emergency'), resolveAlertValidation, resolveAlert);

// Hospital routes
router.get('/hospitals/nearby', [
  query('lat').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  query('lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  query('radius').optional().isFloat({ min: 1, max: 100 }).withMessage('Radius must be between 1 and 100 km'),
  query('services').optional().notEmpty().withMessage('Services cannot be empty'),
], getNearbyHospitals);

// Emergency contact routes
const createContactValidation = [
  body('name').notEmpty().withMessage('Name is required').isLength({ max: 100 }).withMessage('Name too long'),
  body('relationship').isIn([
    'spouse', 'parent', 'child', 'sibling', 'grandparent', 'grandchild',
    'aunt', 'uncle', 'cousin', 'friend', 'neighbor', 'colleague', 'other'
  ]).withMessage('Invalid relationship'),
  body('phoneNumbers').isArray({ min: 1 }).withMessage('At least one phone number required'),
  body('phoneNumbers.*.type').isIn(['mobile', 'home', 'work', 'other']).withMessage('Invalid phone type'),
  body('phoneNumbers.*.number').notEmpty().withMessage('Phone number required'),
  body('email').optional().isEmail().withMessage('Invalid email'),
  body('canAuthorizeTreatment').optional().isBoolean().withMessage('canAuthorizeTreatment must be boolean'),
  body('medicalProxy').optional().isBoolean().withMessage('medicalProxy must be boolean'),
];
router.post('/contacts', createContactValidation, createEmergencyContact);

router.get('/contacts', getEmergencyContacts);

// Update emergency contact
const updateContactValidation = [
  param('id').isMongoId().withMessage('Invalid contact ID'),
  body('name').optional().notEmpty().withMessage('Name cannot be empty').isLength({ max: 100 }).withMessage('Name too long'),
  body('relationship').optional().isIn([
    'spouse', 'parent', 'child', 'sibling', 'grandparent', 'grandchild',
    'aunt', 'uncle', 'cousin', 'friend', 'neighbor', 'colleague', 'other'
  ]).withMessage('Invalid relationship'),
  body('phoneNumbers').optional().isArray({ min: 1 }).withMessage('At least one phone number required'),
  body('email').optional().isEmail().withMessage('Invalid email'),
];
router.put('/contacts/:id', updateContactValidation, async (req, res) => {
  try {
    const contact = await EmergencyContact.findOneAndUpdate(
      { _id: req.params.id, patientId: req.user._id },
      req.body,
      { new: true }
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        message: 'Emergency contact not found',
      });
    }

    res.json({
      success: true,
      message: 'Emergency contact updated successfully',
      data: contact,
    });
  } catch (error) {
    console.error('Update emergency contact error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
});

// Delete emergency contact
router.delete('/contacts/:id', [
  param('id').isMongoId().withMessage('Invalid contact ID'),
], async (req, res) => {
  try {
    const contact = await EmergencyContact.findOneAndUpdate(
      { _id: req.params.id, patientId: req.user._id },
      { isActive: false },
      { new: true }
    );

    if (!contact) {
      return res.status(404).json({
        success: false,
        message: 'Emergency contact not found',
      });
    }

    res.json({
      success: true,
      message: 'Emergency contact deleted successfully',
    });
  } catch (error) {
    console.error('Delete emergency contact error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
});

module.exports = router;
