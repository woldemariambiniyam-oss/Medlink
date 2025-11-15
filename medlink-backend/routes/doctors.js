const express = require('express');
const { body, param, query } = require('express-validator');
const {
  searchDoctors,
  getNearbyDoctors,
  getDoctorProfile,
  createReview,
  getSpecializations,
} = require('../controllers/doctorController');
const { authenticateToken } = require('../middleware/authMiddleware');

const router = express.Router();

// Public routes (no authentication required)
router.get('/search', [
  query('query').optional().notEmpty().withMessage('Search query cannot be empty'),
  query('specialization').optional().notEmpty().withMessage('Specialization cannot be empty'),
  query('location').optional().notEmpty().withMessage('Location cannot be empty'),
  query('availability').optional().isIn(['today', 'tomorrow', 'weekend']).withMessage('Invalid availability'),
  query('rating').optional().isFloat({ min: 0, max: 5 }).withMessage('Rating must be between 0 and 5'),
  query('language').optional().isIn(['en', 'am']).withMessage('Invalid language'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100'),
  query('sortBy').optional().isIn(['rating', 'experience', 'name', 'distance']).withMessage('Invalid sort field'),
  query('sortOrder').optional().isIn(['asc', 'desc']).withMessage('Invalid sort order'),
], searchDoctors);

router.get('/nearby', [
  query('lat').isFloat({ min: -90, max: 90 }).withMessage('Invalid latitude'),
  query('lng').isFloat({ min: -180, max: 180 }).withMessage('Invalid longitude'),
  query('radius').optional().isFloat({ min: 1, max: 100 }).withMessage('Radius must be between 1 and 100 km'),
  query('specialization').optional().notEmpty().withMessage('Specialization cannot be empty'),
], getNearbyDoctors);

router.get('/specializations', getSpecializations);

// Authentication required for these routes
router.use(authenticateToken);

router.get('/:id', [
  param('id').isMongoId().withMessage('Invalid doctor ID'),
], getDoctorProfile);

router.post('/:doctorId/reviews', [
  param('doctorId').isMongoId().withMessage('Invalid doctor ID'),
  body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5'),
  body('title').notEmpty().withMessage('Title is required').isLength({ max: 100 }).withMessage('Title too long'),
  body('comment').notEmpty().withMessage('Comment is required').isLength({ max: 500 }).withMessage('Comment too long'),
  body('appointmentId').optional().isMongoId().withMessage('Invalid appointment ID'),
  body('categories.punctuality').optional().isInt({ min: 1, max: 5 }).withMessage('Invalid punctuality rating'),
  body('categories.bedsideManner').optional().isInt({ min: 1, max: 5 }).withMessage('Invalid bedside manner rating'),
  body('categories.explanation').optional().isInt({ min: 1, max: 5 }).withMessage('Invalid explanation rating'),
  body('categories.treatment').optional().isInt({ min: 1, max: 5 }).withMessage('Invalid treatment rating'),
  body('categories.waitingTime').optional().isInt({ min: 1, max: 5 }).withMessage('Invalid waiting time rating'),
  body('isAnonymous').optional().isBoolean().withMessage('isAnonymous must be boolean'),
], createReview);

module.exports = router;
