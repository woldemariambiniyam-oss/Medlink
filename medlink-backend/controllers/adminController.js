const User = require('../models/User');
const SystemLog = require('../models/SystemLog');
const Configuration = require('../models/Configuration');
const AdminAction = require('../models/AdminAction');
const { validationResult } = require('express-validator');

// Get admin dashboard data
const getAdminDashboard = async (req, res) => {
  try {
    // User statistics
    const userStats = await User.aggregate([
      {
        $group: {
          _id: '$role',
          count: { $sum: 1 },
          active: { $sum: { $cond: ['$isActive', 1, 0] } },
        }
      }
    ]);

    // System health metrics
    const healthMetrics = await SystemLog.getHealthMetrics(24);

    // Recent system logs
    const recentLogs = await SystemLog.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .select('level category message createdAt');

    // Pending admin actions
    const pendingActions = await AdminAction.countDocuments({
      requiresApproval: true,
      status: 'pending',
    });

    // Recent admin actions
    const recentActions = await AdminAction.find()
      .populate('adminId', 'profile.firstName profile.lastName')
      .sort({ createdAt: -1 })
      .limit(5);

    res.json({
      success: true,
      data: {
        userStats,
        healthMetrics,
        recentLogs,
        pendingActions,
        recentActions,
      },
    });
  } catch (error) {
    console.error('Get admin dashboard error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get users with filtering and pagination
const getUsers = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      role,
      status,
      search,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = req.query;

    const query = {};

    if (role) query.role = role;
    if (status === 'active') query.isActive = true;
    else if (status === 'inactive') query.isActive = false;

    if (search) {
      query.$or = [
        { 'profile.firstName': new RegExp(search, 'i') },
        { 'profile.lastName': new RegExp(search, 'i') },
        { email: new RegExp(search, 'i') },
        { phone: new RegExp(search, 'i') },
      ];
    }

    const sort = {};
    sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

    const users = await User.find(query)
      .select('profile email phone role isActive createdAt lastLogin')
      .sort(sort)
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: users,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update user status
const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive, reason } = req.body;

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const oldStatus = user.isActive;
    user.isActive = isActive;
    await user.save();

    // Log admin action
    await AdminAction.logAction({
      adminId: req.user._id,
      action: isActive ? 'user_activate' : 'user_suspend',
      targetType: 'user',
      targetId: id,
      details: { reason },
      changes: { before: { isActive: oldStatus }, after: { isActive } },
      reason,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      riskLevel: 'medium',
    });

    res.json({
      success: true,
      message: `User ${isActive ? 'activated' : 'suspended'} successfully`,
      data: user,
    });
  } catch (error) {
    console.error('Update user status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update user role
const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role, reason } = req.body;

    const validRoles = ['patient', 'doctor', 'pharmacy', 'admin', 'efda'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role',
      });
    }

    const user = await User.findById(id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const oldRole = user.role;
    user.role = role;
    await user.save();

    // Log admin action
    await AdminAction.logAction({
      adminId: req.user._id,
      action: 'user_role_change',
      targetType: 'user',
      targetId: id,
      details: { reason },
      changes: { before: { role: oldRole }, after: { role } },
      reason,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      riskLevel: 'high',
    });

    res.json({
      success: true,
      message: 'User role updated successfully',
      data: user,
    });
  } catch (error) {
    console.error('Update user role error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get system logs
const getSystemLogs = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 50,
      level,
      category,
      source,
      resolved,
      startDate,
      endDate,
    } = req.query;

    const query = {};

    if (level) query.level = level;
    if (category) query.category = category;
    if (source) query.source = source;
    if (resolved !== undefined) query.resolved = resolved === 'true';

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const logs = await SystemLog.find(query)
      .populate('userId', 'profile.firstName profile.lastName email')
      .populate('resolvedBy', 'profile.firstName profile.lastName')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await SystemLog.countDocuments(query);

    res.json({
      success: true,
      data: logs,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get system logs error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Resolve system log
const resolveSystemLog = async (req, res) => {
  try {
    const { id } = req.params;
    const { resolution } = req.body;

    const log = await SystemLog.findById(id);

    if (!log) {
      return res.status(404).json({
        success: false,
        message: 'System log not found',
      });
    }

    await log.resolve(req.user._id, resolution);

    res.json({
      success: true,
      message: 'System log resolved',
      data: log,
    });
  } catch (error) {
    console.error('Resolve system log error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get system configuration
const getSystemConfig = async (req, res) => {
  try {
    const configs = await Configuration.find()
      .populate('lastModifiedBy', 'profile.firstName profile.lastName')
      .sort({ category: 1, key: 1 });

    res.json({
      success: true,
      data: configs,
    });
  } catch (error) {
    console.error('Get system config error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update system configuration
const updateSystemConfig = async (req, res) => {
  try {
    const { key, value } = req.body;

    const config = await Configuration.setValue(key, value, req.user._id);

    // Log admin action
    await AdminAction.logAction({
      adminId: req.user._id,
      action: 'system_config_update',
      targetType: 'system_config',
      targetId: config._id,
      details: { key, value },
      changes: { before: config.defaultValue, after: value },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      riskLevel: config.requiresRestart ? 'high' : 'medium',
    });

    res.json({
      success: true,
      message: 'Configuration updated successfully',
      data: config,
    });
  } catch (error) {
    console.error('Update system config error:', error);
    res.status(400).json({
      success: false,
      message: error.message,
    });
  }
};

// Get admin actions/audit trail
const getAdminActions = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 20,
      adminId,
      action,
      riskLevel,
      status,
      startDate,
      endDate,
    } = req.query;

    const query = {};

    if (adminId) query.adminId = adminId;
    if (action) query.action = action;
    if (riskLevel) query.riskLevel = riskLevel;
    if (status) query.status = status;

    if (startDate || endDate) {
      query.createdAt = {};
      if (startDate) query.createdAt.$gte = new Date(startDate);
      if (endDate) query.createdAt.$lte = new Date(endDate);
    }

    const actions = await AdminAction.find(query)
      .populate('adminId', 'profile.firstName profile.lastName email')
      .populate('approvedBy', 'profile.firstName profile.lastName')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await AdminAction.countDocuments(query);

    res.json({
      success: true,
      data: actions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get admin actions error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Bulk user actions
const bulkUserAction = async (req, res) => {
  try {
    const { userIds, action, reason } = req.body;

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'User IDs array is required',
      });
    }

    const validActions = ['activate', 'suspend', 'delete'];
    if (!validActions.includes(action)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid action',
      });
    }

    const results = [];
    const errors = [];

    for (const userId of userIds) {
      try {
        const user = await User.findById(userId);
        if (!user) {
          errors.push({ userId, error: 'User not found' });
          continue;
        }

        let oldValue, newValue;
        switch (action) {
          case 'activate':
            oldValue = user.isActive;
            user.isActive = true;
            newValue = true;
            break;
          case 'suspend':
            oldValue = user.isActive;
            user.isActive = false;
            newValue = false;
            break;
          case 'delete':
            await user.remove();
            break;
        }

        if (action !== 'delete') {
          await user.save();
        }

        results.push({ userId, action, success: true });

        // Log individual action
        await AdminAction.logAction({
          adminId: req.user._id,
          action: `user_${action}`,
          targetType: 'user',
          targetId: userId,
          details: { bulk: true, reason },
          changes: action !== 'delete' ? { before: { isActive: oldValue }, after: { isActive: newValue } } : undefined,
          reason,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent'),
          riskLevel: action === 'delete' ? 'critical' : 'medium',
        });

      } catch (error) {
        errors.push({ userId, error: error.message });
      }
    }

    // Log bulk action summary
    await AdminAction.logAction({
      adminId: req.user._id,
      action: 'bulk_user_action',
      targetType: 'user',
      details: {
        action,
        totalUsers: userIds.length,
        successful: results.length,
        failed: errors.length,
        reason,
      },
      reason,
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      riskLevel: 'high',
    });

    res.json({
      success: true,
      message: `Bulk ${action} completed`,
      data: {
        successful: results,
        failed: errors,
      },
    });
  } catch (error) {
    console.error('Bulk user action error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// System maintenance mode
const setMaintenanceMode = async (req, res) => {
  try {
    const { enabled, message } = req.body;

    await Configuration.setValue('system.maintenance_mode', enabled, req.user._id);

    // Log admin action
    await AdminAction.logAction({
      adminId: req.user._id,
      action: 'system_maintenance',
      targetType: 'system_config',
      details: { enabled, message },
      ipAddress: req.ip,
      userAgent: req.get('User-Agent'),
      riskLevel: 'high',
    });

    res.json({
      success: true,
      message: `Maintenance mode ${enabled ? 'enabled' : 'disabled'}`,
    });
  } catch (error) {
    console.error('Set maintenance mode error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  getAdminDashboard,
  getUsers,
  updateUserStatus,
  updateUserRole,
  getSystemLogs,
  resolveSystemLog,
  getSystemConfig,
  updateSystemConfig,
  getAdminActions,
  bulkUserAction,
  setMaintenanceMode,
};
