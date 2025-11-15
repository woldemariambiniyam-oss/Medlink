const express = require('express');
const router = express.Router();
const { authenticateToken } = require('../middleware/authMiddleware');
const { getDashboardData } = require('../controllers/dashboardController');

// Get dashboard data (protected)
router.get('/', authenticateToken, getDashboardData);

module.exports = router;
