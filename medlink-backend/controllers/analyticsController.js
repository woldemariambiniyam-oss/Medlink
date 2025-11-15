const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Pharmacy = require('../models/Pharmacy');
const Appointment = require('../models/Appointment');
const Prescription = require('../models/Prescription');
const PharmacyOrder = require('../models/PharmacyOrder');
const EmergencyAlert = require('../models/EmergencyAlert');
const Payment = require('../models/Payment');
const Review = require('../models/Review');

// Get dashboard overview metrics
const getDashboardOverview = async (req, res) => {
  try {
    const { period = '30d' } = req.query;

    // Calculate date range
    const endDate = new Date();
    const startDate = new Date();
    if (period === '7d') startDate.setDate(endDate.getDate() - 7);
    else if (period === '30d') startDate.setDate(endDate.getDate() - 30);
    else if (period === '90d') startDate.setDate(endDate.getDate() - 90);
    else if (period === '1y') startDate.setFullYear(endDate.getFullYear() - 1);

    // User statistics
    const totalUsers = await User.countDocuments();
    const newUsers = await User.countDocuments({ createdAt: { $gte: startDate } });
    const activeUsers = await User.countDocuments({ lastLogin: { $gte: startDate } });

    // Patient statistics
    const totalPatients = await Patient.countDocuments();
    const newPatients = await Patient.countDocuments({ createdAt: { $gte: startDate } });

    // Doctor statistics
    const totalDoctors = await Doctor.countDocuments();
    const verifiedDoctors = await Doctor.countDocuments({ isVerified: true });

    // Pharmacy statistics
    const totalPharmacies = await Pharmacy.countDocuments();
    const activePharmacies = await Pharmacy.countDocuments({ isActive: true });

    // Appointment statistics
    const totalAppointments = await Appointment.countDocuments();
    const appointmentsInPeriod = await Appointment.countDocuments({
      createdAt: { $gte: startDate }
    });
    const completedAppointments = await Appointment.countDocuments({
      status: 'completed',
      createdAt: { $gte: startDate }
    });

    // Pharmacy orders
    const totalOrders = await PharmacyOrder.countDocuments();
    const ordersInPeriod = await PharmacyOrder.countDocuments({
      createdAt: { $gte: startDate }
    });
    const completedOrders = await PharmacyOrder.countDocuments({
      orderStatus: 'delivered',
      createdAt: { $gte: startDate }
    });

    // Emergency alerts
    const totalAlerts = await EmergencyAlert.countDocuments();
    const alertsInPeriod = await EmergencyAlert.countDocuments({
      createdAt: { $gte: startDate }
    });
    const resolvedAlerts = await EmergencyAlert.countDocuments({
      'resolution.outcome': { $in: ['resolved', 'transported'] },
      createdAt: { $gte: startDate }
    });

    // Payment statistics
    const totalPayments = await Payment.countDocuments();
    const paymentsInPeriod = await Payment.countDocuments({
      createdAt: { $gte: startDate }
    });
    const successfulPayments = await Payment.countDocuments({
      status: 'completed',
      createdAt: { $gte: startDate }
    });

    // Revenue calculation
    const revenueResult = await Payment.aggregate([
      { $match: { status: 'completed', createdAt: { $gte: startDate } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const totalRevenue = revenueResult.length > 0 ? revenueResult[0].total : 0;

    res.json({
      success: true,
      data: {
        users: {
          total: totalUsers,
          new: newUsers,
          active: activeUsers,
        },
        patients: {
          total: totalPatients,
          new: newPatients,
        },
        doctors: {
          total: totalDoctors,
          verified: verifiedDoctors,
        },
        pharmacies: {
          total: totalPharmacies,
          active: activePharmacies,
        },
        appointments: {
          total: totalAppointments,
          inPeriod: appointmentsInPeriod,
          completed: completedAppointments,
          completionRate: appointmentsInPeriod > 0 ? (completedAppointments / appointmentsInPeriod * 100).toFixed(2) : 0,
        },
        pharmacy: {
          totalOrders,
          ordersInPeriod,
          completed: completedOrders,
          completionRate: ordersInPeriod > 0 ? (completedOrders / ordersInPeriod * 100).toFixed(2) : 0,
        },
        emergency: {
          totalAlerts,
          alertsInPeriod,
          resolved: resolvedAlerts,
          resolutionRate: alertsInPeriod > 0 ? (resolvedAlerts / alertsInPeriod * 100).toFixed(2) : 0,
        },
        payments: {
          total: totalPayments,
          inPeriod: paymentsInPeriod,
          successful: successfulPayments,
          successRate: paymentsInPeriod > 0 ? (successfulPayments / paymentsInPeriod * 100).toFixed(2) : 0,
          revenue: totalRevenue,
        },
        period,
      },
    });
  } catch (error) {
    console.error('Get dashboard overview error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get user activity analytics
const getUserActivityAnalytics = async (req, res) => {
  try {
    const { startDate, endDate, groupBy = 'day' } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    // User registrations over time
    const registrationStats = await User.aggregate([
      { $match: { createdAt: { $gte: start, $lte: end } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: groupBy === 'day' ? '%Y-%m-%d' : groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d',
              date: '$createdAt'
            }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // User logins over time
    const loginStats = await User.aggregate([
      { $match: { lastLogin: { $gte: start, $lte: end } } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: groupBy === 'day' ? '%Y-%m-%d' : groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d',
              date: '$lastLogin'
            }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // User distribution by role
    const roleDistribution = await User.aggregate([
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);

    res.json({
      success: true,
      data: {
        registrationStats,
        loginStats,
        roleDistribution,
        period: { start, end, groupBy },
      },
    });
  } catch (error) {
    console.error('Get user activity analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get appointment analytics
const getAppointmentAnalytics = async (req, res) => {
  try {
    const { startDate, endDate, doctorId } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    let matchQuery = { createdAt: { $gte: start, $lte: end } };
    if (doctorId) matchQuery.doctorId = doctorId;

    // Appointment status distribution
    const statusStats = await Appointment.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Appointments by specialty
    const specialtyStats = await Appointment.aggregate([
      { $match: matchQuery },
      {
        $lookup: {
          from: 'doctors',
          localField: 'doctorId',
          foreignField: '_id',
          as: 'doctor'
        }
      },
      { $unwind: '$doctor' },
      {
        $lookup: {
          from: 'specializations',
          localField: 'doctor.specialization',
          foreignField: '_id',
          as: 'specialization'
        }
      },
      { $unwind: '$specialization' },
      { $group: { _id: '$specialization.name', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Appointments over time
    const timeStats = await Appointment.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // Average consultation fee by specialty
    const feeStats = await Appointment.aggregate([
      { $match: matchQuery },
      {
        $lookup: {
          from: 'doctors',
          localField: 'doctorId',
          foreignField: '_id',
          as: 'doctor'
        }
      },
      { $unwind: '$doctor' },
      {
        $lookup: {
          from: 'specializations',
          localField: 'doctor.specialization',
          foreignField: '_id',
          as: 'specialization'
        }
      },
      { $unwind: '$specialization' },
      {
        $group: {
          _id: '$specialization.name',
          avgFee: { $avg: '$doctor.consultationFee' },
          minFee: { $min: '$doctor.consultationFee' },
          maxFee: { $max: '$doctor.consultationFee' }
        }
      },
      { $sort: { avgFee: -1 } }
    ]);

    res.json({
      success: true,
      data: {
        statusStats,
        specialtyStats,
        timeStats,
        feeStats,
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get appointment analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get pharmacy analytics
const getPharmacyAnalytics = async (req, res) => {
  try {
    const { startDate, endDate, pharmacyId } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    let matchQuery = { createdAt: { $gte: start, $lte: end } };
    if (pharmacyId) matchQuery.pharmacyId = pharmacyId;

    // Order status distribution
    const orderStats = await PharmacyOrder.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$orderStatus', count: { $sum: 1 } } }
    ]);

    // Revenue over time
    const revenueStats = await PharmacyOrder.aggregate([
      { $match: { ...matchQuery, orderStatus: 'delivered' } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
          },
          revenue: { $sum: '$totalAmount' },
          orders: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // Top selling medicines
    const topMedicines = await PharmacyOrder.aggregate([
      { $match: matchQuery },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.medicineId',
          name: { $first: '$items.name' },
          totalSold: { $sum: '$items.quantity' },
          revenue: { $sum: '$items.totalPrice' }
        }
      },
      { $sort: { totalSold: -1 } },
      { $limit: 10 }
    ]);

    // Pharmacy performance
    const pharmacyPerformance = await PharmacyOrder.aggregate([
      { $match: matchQuery },
      {
        $lookup: {
          from: 'pharmacies',
          localField: 'pharmacyId',
          foreignField: '_id',
          as: 'pharmacy'
        }
      },
      { $unwind: '$pharmacy' },
      {
        $group: {
          _id: '$pharmacy.businessName',
          totalOrders: { $sum: 1 },
          totalRevenue: { $sum: '$totalAmount' },
          completedOrders: {
            $sum: { $cond: [{ $eq: ['$orderStatus', 'delivered'] }, 1, 0] }
          }
        }
      },
      {
        $addFields: {
          completionRate: {
            $multiply: [{ $divide: ['$completedOrders', '$totalOrders'] }, 100]
          }
        }
      },
      { $sort: { totalRevenue: -1 } }
    ]);

    res.json({
      success: true,
      data: {
        orderStats,
        revenueStats,
        topMedicines,
        pharmacyPerformance,
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get pharmacy analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get emergency analytics
const getEmergencyAnalytics = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    const matchQuery = { createdAt: { $gte: start, $lte: end } };

    // Alert type distribution
    const alertTypeStats = await EmergencyAlert.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$alertType', count: { $sum: 1 } } }
    ]);

    // Severity distribution
    const severityStats = await EmergencyAlert.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$severity', count: { $sum: 1 } } }
    ]);

    // Response time analysis
    const responseTimeStats = await EmergencyAlert.aggregate([
      { $match: { ...matchQuery, 'response.status': 'delivered' } },
      {
        $addFields: {
          responseTimeMinutes: {
            $divide: [
              { $subtract: ['$response.actualDeliveryTime', '$createdAt'] },
              1000 * 60
            ]
          }
        }
      },
      {
        $group: {
          _id: null,
          avgResponseTime: { $avg: '$responseTimeMinutes' },
          minResponseTime: { $min: '$responseTimeMinutes' },
          maxResponseTime: { $max: '$responseTimeMinutes' }
        }
      }
    ]);

    // Resolution outcomes
    const resolutionStats = await EmergencyAlert.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$resolution.outcome', count: { $sum: 1 } } }
    ]);

    // Alerts over time
    const timeStats = await EmergencyAlert.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    res.json({
      success: true,
      data: {
        alertTypeStats,
        severityStats,
        responseTimeStats: responseTimeStats[0] || {},
        resolutionStats,
        timeStats,
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get emergency analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get payment analytics
const getPaymentAnalytics = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    const matchQuery = { createdAt: { $gte: start, $lte: end } };

    // Payment status distribution
    const statusStats = await Payment.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    // Payment method distribution
    const methodStats = await Payment.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$paymentMethod', count: { $sum: 1 } } }
    ]);

    // Revenue over time
    const revenueStats = await Payment.aggregate([
      { $match: { ...matchQuery, status: 'completed' } },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
          },
          revenue: { $sum: '$amount' },
          transactions: { $sum: 1 }
        }
      },
      { $sort: { '_id': 1 } }
    ]);

    // Revenue by order type
    const revenueByType = await Payment.aggregate([
      { $match: { ...matchQuery, status: 'completed' } },
      {
        $group: {
          _id: '$orderType',
          revenue: { $sum: '$amount' },
          transactions: { $sum: 1 }
        }
      }
    ]);

    res.json({
      success: true,
      data: {
        statusStats,
        methodStats,
        revenueStats,
        revenueByType,
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get payment analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get doctor performance analytics
const getDoctorPerformanceAnalytics = async (req, res) => {
  try {
    const { startDate, endDate, doctorId } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    let matchQuery = { createdAt: { $gte: start, $lte: end } };
    if (doctorId) matchQuery.doctorId = doctorId;

    // Doctor appointment stats
    const appointmentStats = await Appointment.aggregate([
      { $match: matchQuery },
      {
        $lookup: {
          from: 'doctors',
          localField: 'doctorId',
          foreignField: '_id',
          as: 'doctor'
        }
      },
      { $unwind: '$doctor' },
      {
        $group: {
          _id: {
            doctorId: '$doctorId',
            name: { $concat: ['$doctor.profile.firstName', ' ', '$doctor.profile.lastName'] }
          },
          totalAppointments: { $sum: 1 },
          completedAppointments: {
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
          },
          cancelledAppointments: {
            $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] }
          },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$doctor.consultationFee', 0] }
          }
        }
      },
      {
        $addFields: {
          completionRate: {
            $multiply: [{ $divide: ['$completedAppointments', '$totalAppointments'] }, 100]
          }
        }
      },
      { $sort: { totalAppointments: -1 } }
    ]);

    // Doctor ratings
    const ratingStats = await Review.aggregate([
      { $match: { ...matchQuery, targetType: 'doctor' } },
      {
        $group: {
          _id: '$targetId',
          avgRating: { $avg: '$rating' },
          totalReviews: { $sum: 1 },
          ratingDistribution: {
            $push: '$rating'
          }
        }
      }
    ]);

    res.json({
      success: true,
      data: {
        appointmentStats,
        ratingStats,
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get doctor performance analytics error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  getDashboardOverview,
  getUserActivityAnalytics,
  getAppointmentAnalytics,
  getPharmacyAnalytics,
  getEmergencyAnalytics,
  getPaymentAnalytics,
  getDoctorPerformanceAnalytics,
};
