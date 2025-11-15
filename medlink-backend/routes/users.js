const express = require('express');
const { body } = require('express-validator');
const {
  getProfile,
  updateProfile,
  getSettings,
  updateSettings,
  uploadAvatar,
  deactivateAccount,
  exportData,
} = require('../controllers/userController');
const { authenticateToken } = require('../middleware/authMiddleware');
const { uploadAvatar: uploadAvatarMiddleware } = require('../utils/fileUpload');

const router = express.Router();

// Authentication middleware for all routes
router.use(authenticateToken);

// GET /api/users/profile - Get user profile
router.get('/profile', getProfile);

// PUT /api/users/profile - Update user profile
const updateProfileValidation = [
  body('firstName').optional().notEmpty().withMessage('First name cannot be empty'),
  body('lastName').optional().notEmpty().withMessage('Last name cannot be empty'),
  body('phone').optional().isMobilePhone().withMessage('Valid phone number is required'),
  body('language').optional().isIn(['en', 'am']).withMessage('Invalid language'),
  // Role-specific fields would have additional validation based on role
];
router.put('/profile', updateProfileValidation, updateProfile);

// GET /api/users/settings - Get user settings
router.get('/settings', getSettings);

// PUT /api/users/settings - Update user settings
const updateSettingsValidation = [
  body('notifications.email').optional().isBoolean().withMessage('Email notifications must be boolean'),
  body('notifications.sms').optional().isBoolean().withMessage('SMS notifications must be boolean'),
  body('notifications.push').optional().isBoolean().withMessage('Push notifications must be boolean'),
  body('privacy.profileVisible').optional().isBoolean().withMessage('Profile visibility must be boolean'),
  body('privacy.dataSharing').optional().isBoolean().withMessage('Data sharing must be boolean'),
  body('language').optional().isIn(['en', 'am']).withMessage('Invalid language'),
];
router.put('/settings', updateSettingsValidation, updateSettings);

// POST /api/users/upload-avatar - Upload avatar
router.post('/upload-avatar', uploadAvatarMiddleware, [
  // File validation is handled by multer
], uploadAvatar);

// POST /api/users/deactivate - Deactivate account
const deactivateValidation = [
  body('reason').optional().notEmpty().withMessage('Reason is required'),
  body('feedback').optional().isLength({ max: 1000 }).withMessage('Feedback too long'),
];
router.post('/deactivate', deactivateValidation, deactivateAccount);

// GET /api/users/export-data - Export user data
router.get('/export-data', exportData);

module.exports = router;
