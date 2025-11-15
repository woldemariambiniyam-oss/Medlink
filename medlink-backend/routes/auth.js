const express = require('express');
const { body } = require('express-validator');
const {
  register,
  login,
  verifyEmail,
  forgotPassword,
  resetPassword,
  refreshToken,
  logout,
  validateToken,
} = require('../controllers/authController');
const { authLimiter, passwordResetLimiter, emailVerificationLimiter } = require('../middleware/rateLimitMiddleware');
const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

// Registration validation
const registerValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
  body('role')
    .isIn(['patient', 'doctor', 'pharmacy', 'admin', 'efda'])
    .withMessage('Invalid role'),
  body('firstName').notEmpty().withMessage('First name is required'),
  body('lastName').notEmpty().withMessage('Last name is required'),
  body('phone').optional().isMobilePhone().withMessage('Valid phone number is required'),
];

// Login validation
const loginValidation = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required'),
];

// Password reset validation
const resetPasswordValidation = [
  body('newPassword')
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters long'),
  body('token').notEmpty().withMessage('Reset token is required'),
];

// POST /api/auth/register
router.post('/register', authLimiter, registerValidation, register);

// POST /api/auth/login
router.post('/login', authLimiter, loginValidation, login);

// POST /api/auth/verify-email
router.post('/verify-email', emailVerificationLimiter, [
  body('token').notEmpty().withMessage('Verification token is required'),
], verifyEmail);

// POST /api/auth/forgot-password
router.post('/forgot-password', passwordResetLimiter, [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
], forgotPassword);

// POST /api/auth/reset-password
router.post('/reset-password', passwordResetLimiter, resetPasswordValidation, resetPassword);

// POST /api/auth/refresh-token
router.post('/refresh-token', [
  body('refreshToken').notEmpty().withMessage('Refresh token is required'),
], refreshToken);

// GET /api/auth/validate
router.get('/validate', authMiddleware.authenticateToken, validateToken);

// POST /api/auth/logout
router.post('/logout', logout);

module.exports = router;
