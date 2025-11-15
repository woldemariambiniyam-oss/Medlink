const express = require('express');
const { body, param, query } = require('express-validator');
const {
  registerPharmacy,
  searchPharmacies,
  getPharmacyProfile,
  updatePharmacyProfile,
  verifyPharmacy,
  createPharmacyOrder,
  createOrderFromPrescription,
  getPatientOrders,
  getPharmacyOrders,
  updateOrderStatus,
  cancelOrder,
  getPharmacyInventory,
  updateInventory,
  getInventoryAlerts,
  addMedicineToCatalog,
} = require('../controllers/pharmacyController');
const { authenticateToken, authorizeRoles } = require('../middleware/authMiddleware');

const router = express.Router();

// Public routes (no authentication required)
router.get('/search', [
  query('query').optional().notEmpty().withMessage('Search query cannot be empty'),
  query('location').optional().notEmpty().withMessage('Location cannot be empty'),
  query('services').optional().notEmpty().withMessage('Services cannot be empty'),
  query('openNow').optional().isIn(['true', 'false']).withMessage('openNow must be true or false'),
  query('delivery').optional().isIn(['true', 'false']).withMessage('delivery must be true or false'),
  query('lat').optional().isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  query('lng').optional().isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  query('radius').optional().isFloat({ min: 1, max: 100 }).withMessage('Radius must be between 1 and 100 km'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
], searchPharmacies);

// Authentication required for these routes
router.use(authenticateToken);

// Pharmacy registration (pharmacy role only)
const registerPharmacyValidation = [
  body('businessName').notEmpty().withMessage('Business name is required'),
  body('licenseNumber').notEmpty().withMessage('License number is required'),
  body('address.street').notEmpty().withMessage('Street address is required'),
  body('address.city').notEmpty().withMessage('City is required'),
  body('address.coordinates.latitude').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  body('address.coordinates.longitude').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  body('businessPhone').notEmpty().withMessage('Business phone is required'),
];
router.post('/register', authorizeRoles('pharmacy'), registerPharmacyValidation, registerPharmacy);

router.get('/:id', [
  param('id').isMongoId().withMessage('Invalid pharmacy ID'),
], getPharmacyProfile);

// Update pharmacy profile
router.put('/:id', [
  param('id').isMongoId().withMessage('Invalid pharmacy ID'),
], updatePharmacyProfile);

// Verify pharmacy (admin only)
router.post('/:id/verify', [
  param('id').isMongoId().withMessage('Invalid pharmacy ID'),
  body('verified').isBoolean().withMessage('Verified must be boolean'),
], authorizeRoles('admin'), verifyPharmacy);

// Pharmacy order routes
const createOrderValidation = [
  body('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  body('items').isArray({ min: 1 }).withMessage('At least one item required'),
  body('items.*.medicineId').isMongoId().withMessage('Invalid medicine ID'),
  body('items.*.name').notEmpty().withMessage('Medicine name required'),
  body('items.*.quantity').isInt({ min: 1 }).withMessage('Quantity must be positive'),
  body('orderType').isIn(['prescription_fill', 'over_the_counter', 'delivery', 'pickup']).withMessage('Invalid order type'),
  body('paymentMethod').isIn(['cash', 'card', 'mobile_money', 'insurance']).withMessage('Invalid payment method'),
  body('deliveryAddress.street').optional().notEmpty().withMessage('Street address required for delivery'),
  body('deliveryAddress.city').optional().notEmpty().withMessage('City required for delivery'),
  body('specialInstructions').optional().isLength({ max: 500 }).withMessage('Instructions too long'),
  body('prescriptionId').optional().isMongoId().withMessage('Invalid prescription ID'),
];
router.post('/orders', createOrderValidation, createPharmacyOrder);

// Create order from prescription
router.post('/orders/from-prescription', [
  body('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  body('prescriptionId').isMongoId().withMessage('Invalid prescription ID'),
  body('deliveryOption').isIn(['delivery', 'pickup']).withMessage('Invalid delivery option'),
], createOrderFromPrescription);

// Patient order routes
router.get('/orders/my-orders', [
  query('status').optional().isIn([
    'pending', 'confirmed', 'preparing', 'ready_for_pickup',
    'out_for_delivery', 'delivered', 'cancelled', 'refunded'
  ]).withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
], getPatientOrders);

// Pharmacy staff routes
router.get('/:pharmacyId/orders', [
  param('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  query('status').optional().isIn([
    'pending', 'confirmed', 'preparing', 'ready_for_pickup',
    'out_for_delivery', 'delivered', 'cancelled', 'refunded'
  ]).withMessage('Invalid status'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
], getPharmacyOrders);

const updateOrderValidation = [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('orderStatus').isIn([
    'pending', 'confirmed', 'preparing', 'ready_for_pickup',
    'out_for_delivery', 'delivered', 'cancelled', 'refunded'
  ]).withMessage('Invalid order status'),
  body('pharmacistNotes').optional().isLength({ max: 500 }).withMessage('Notes too long'),
];
router.put('/orders/:id/status', updateOrderValidation, updateOrderStatus);

// Cancel order
router.post('/orders/:id/cancel', [
  param('id').isMongoId().withMessage('Invalid order ID'),
  body('reason').optional().isLength({ max: 500 }).withMessage('Reason too long'),
], cancelOrder);

// Inventory management routes
router.get('/:pharmacyId/inventory', [
  param('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  query('medicineId').optional().isMongoId().withMessage('Invalid medicine ID'),
  query('lowStock').optional().isIn(['true', 'false']).withMessage('lowStock must be true or false'),
], getPharmacyInventory);

const updateInventoryValidation = [
  param('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
  body('medicineId').isMongoId().withMessage('Invalid medicine ID'),
  body('stockLevel').isInt({ min: 0 }).withMessage('Stock level must be non-negative'),
  body('price').optional().isFloat({ min: 0 }).withMessage('Price must be non-negative'),
];
router.put('/:pharmacyId/inventory', updateInventoryValidation, updateInventory);

// Get inventory alerts
router.get('/:pharmacyId/inventory/alerts', [
  param('pharmacyId').isMongoId().withMessage('Invalid pharmacy ID'),
], getInventoryAlerts);

// Add medicine to catalog
router.post('/medicines', [
  body('name').notEmpty().withMessage('Medicine name is required'),
  body('genericName').notEmpty().withMessage('Generic name is required'),
  body('category').isIn([
    'analgesics', 'antibiotics', 'antivirals', 'antifungals', 'antihypertensives',
    'antidiabetics', 'cardiovascular', 'respiratory', 'gastrointestinal', 'neurological',
    'psychiatric', 'hormonal', 'vitamins_supplements', 'vaccines', 'topical', 'other'
  ]).withMessage('Invalid category'),
  body('dosageForm').isIn([
    'tablet', 'capsule', 'syrup', 'injection', 'cream', 'ointment', 'drops', 'inhaler', 'patch', 'powder', 'other'
  ]).withMessage('Invalid dosage form'),
  body('strength').notEmpty().withMessage('Strength is required'),
  body('manufacturer').notEmpty().withMessage('Manufacturer is required'),
], addMedicineToCatalog);

module.exports = router;
