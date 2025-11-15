const User = require('../models/User');
const Appointment = require('../models/Appointment');
const Prescription = require('../models/Prescription');
const MedicalHistory = require('../models/MedicalHistory');

// Get dashboard data for authenticated user
const getDashboardData = async (req, res) => {
  try {
    const userId = req.user._id; // From authMiddleware

    if (req.user.role === 'patient') {
      // Fetch patient-specific data
      const appointments = await Appointment.find({ patient: userId, status: 'scheduled' }).countDocuments();
      const prescriptions = await Prescription.find({ patient: userId, status: 'active' }).countDocuments();
      const records = await MedicalHistory.find({ patient: userId }).countDocuments();

      res.json({
        success: true,
        appointments,
        prescriptions,
        records,
      });
    } else if (req.user.role === 'doctor') {
      // Doctor data (mock for now)
      const todayAppointments = await Appointment.find({
        doctor: userId,
        date: { $gte: new Date().setHours(0,0,0,0), $lte: new Date().setHours(23,59,59,999) },
        status: 'scheduled'
      }).countDocuments();
      const totalPatients = await User.find({ role: 'patient' }).countDocuments();
      const pendingReviews = 0; // Mock

      res.json({
        success: true,
        todayAppointments,
        totalPatients,
        pendingReviews,
      });
    } else if (req.user.role === 'pharmacy') {
      // Pharmacy data (mock)
      const inventoryCount = 0; // From PharmacyInventory model if exists
      const pendingOrders = await PharmacyOrder.find({ pharmacy: userId, status: 'pending' }).countDocuments();
      const todaySales = 0;

      res.json({
        success: true,
        inventoryCount,
        pendingOrders,
        todaySales,
      });
    } else {
      return res.status(403).json({ success: false, message: 'Invalid role for dashboard' });
    }
  } catch (error) {
    console.error('Dashboard data error:', error);
    res.status(500).json({ success: false, message: 'Server error fetching dashboard data' });
  }
};

module.exports = { getDashboardData };
