const Notification = require('../models/Notification');
const NotificationSettings = require('../models/NotificationSettings');
const notificationService = require('../utils/notificationService');
const { validationResult } = require('express-validator');

// Get user notifications
const getUserNotifications = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, archived = false } = req.query;

    const result = await notificationService.getUserNotifications(req.user._id, {
      page,
      limit,
      status,
      archived,
    });

    res.json({
      success: true,
      data: result.notifications,
      pagination: result.pagination,
    });
  } catch (error) {
    console.error('Get user notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get unread count
const getUnreadCount = async (req, res) => {
  try {
    const count = await notificationService.getUnreadCount(req.user._id);

    res.json({
      success: true,
      data: { unreadCount: count },
    });
  } catch (error) {
    console.error('Get unread count error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Mark notification as read
const markAsRead = async (req, res) => {
  try {
    const { id } = req.params;

    await notificationService.markAsRead(id, req.user._id);

    res.json({
      success: true,
      message: 'Notification marked as read',
    });
  } catch (error) {
    console.error('Mark as read error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Mark all notifications as read
const markAllAsRead = async (req, res) => {
  try {
    await Notification.updateMany(
      { recipient: req.user._id, 'status.inApp': 'unread' },
      { 'status.inApp': 'read' }
    );

    res.json({
      success: true,
      message: 'All notifications marked as read',
    });
  } catch (error) {
    console.error('Mark all as read error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Archive notification
const archiveNotification = async (req, res) => {
  try {
    const { id } = req.params;

    await notificationService.archiveNotification(id, req.user._id);

    res.json({
      success: true,
      message: 'Notification archived',
    });
  } catch (error) {
    console.error('Archive notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Delete notification
const deleteNotification = async (req, res) => {
  try {
    const { id } = req.params;

    const notification = await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user._id },
      { isActive: false },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found',
      });
    }

    res.json({
      success: true,
      message: 'Notification deleted',
    });
  } catch (error) {
    console.error('Delete notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get notification settings
const getNotificationSettings = async (req, res) => {
  try {
    let settings = await NotificationSettings.findOne({ userId: req.user._id });

    if (!settings) {
      // Create default settings
      settings = new NotificationSettings({ userId: req.user._id });
      await settings.save();
    }

    res.json({
      success: true,
      data: settings,
    });
  } catch (error) {
    console.error('Get notification settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update notification settings
const updateNotificationSettings = async (req, res) => {
  try {
    const updates = req.body;

    let settings = await NotificationSettings.findOne({ userId: req.user._id });

    if (!settings) {
      settings = new NotificationSettings({ userId: req.user._id });
    }

    // Update settings
    Object.keys(updates).forEach(key => {
      if (key === 'global') {
        settings.global = { ...settings.global, ...updates.global };
      } else if (key === 'channels') {
        settings.channels = { ...settings.channels, ...updates.channels };
      } else if (key === 'categories') {
        settings.categories = { ...settings.categories, ...updates.categories };
      }
    });

    await settings.save();

    res.json({
      success: true,
      message: 'Notification settings updated',
      data: settings,
    });
  } catch (error) {
    console.error('Update notification settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Register device for push notifications
const registerDevice = async (req, res) => {
  try {
    const { token, deviceType } = req.body;

    if (!token || !deviceType) {
      return res.status(400).json({
        success: false,
        message: 'Device token and type are required',
      });
    }

    let settings = await NotificationSettings.findOne({ userId: req.user._id });

    if (!settings) {
      settings = new NotificationSettings({ userId: req.user._id });
    }

    await settings.addDeviceToken(token, deviceType);

    res.json({
      success: true,
      message: 'Device registered for push notifications',
    });
  } catch (error) {
    console.error('Register device error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Unregister device
const unregisterDevice = async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Device token is required',
      });
    }

    const settings = await NotificationSettings.findOne({ userId: req.user._id });

    if (settings) {
      await settings.removeDeviceToken(token);
    }

    res.json({
      success: true,
      message: 'Device unregistered from push notifications',
    });
  } catch (error) {
    console.error('Unregister device error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Send test notification
const sendTestNotification = async (req, res) => {
  try {
    await notificationService.createNotification(
      req.user._id,
      'system_announcement',
      'Test Notification',
      'This is a test notification to verify your notification settings.',
      {},
      { channels: ['in_app', 'push', 'email'] }
    );

    res.json({
      success: true,
      message: 'Test notification sent',
    });
  } catch (error) {
    console.error('Send test notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Create system notification
const createSystemNotification = async (req, res) => {
  try {
    const { recipientIds, type, title, message, data, channels, priority, scheduledFor } = req.body;

    if (!recipientIds || !Array.isArray(recipientIds)) {
      return res.status(400).json({
        success: false,
        message: 'Recipient IDs array is required',
      });
    }

    const notifications = recipientIds.map(recipientId => ({
      recipientId,
      type: type || 'system_announcement',
      title,
      message,
      data: data || {},
      options: {
        channels: channels || ['in_app'],
        priority: priority || 'medium',
        scheduledFor,
        createdBy: req.user._id,
      },
    }));

    const createdNotifications = await notificationService.createBulkNotifications(notifications);

    res.json({
      success: true,
      message: `${createdNotifications.length} notifications created`,
      data: createdNotifications,
    });
  } catch (error) {
    console.error('Create system notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Admin: Get notification statistics
const getNotificationStats = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = endDate ? new Date(endDate) : new Date();

    const matchQuery = { createdAt: { $gte: start, $lte: end } };

    // Total notifications
    const totalNotifications = await Notification.countDocuments(matchQuery);

    // Notifications by type
    const notificationsByType = await Notification.aggregate([
      { $match: matchQuery },
      { $group: { _id: '$type', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Notifications by channel
    const notificationsByChannel = await Notification.aggregate([
      { $match: matchQuery },
      { $unwind: '$channels' },
      { $group: { _id: '$channels', count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]);

    // Delivery statistics
    const deliveryStats = await Notification.aggregate([
      { $match: matchQuery },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          inAppRead: {
            $sum: { $cond: [{ $eq: ['$status.inApp', 'read'] }, 1, 0] }
          },
          pushSent: {
            $sum: { $cond: ['$status.push.sent', 1, 0] }
          },
          emailSent: {
            $sum: { $cond: ['$status.email.sent', 1, 0] }
          },
          smsSent: {
            $sum: { $cond: ['$status.sms.sent', 1, 0] }
          },
        }
      }
    ]);

    res.json({
      success: true,
      data: {
        totalNotifications,
        notificationsByType,
        notificationsByChannel,
        deliveryStats: deliveryStats[0] || {},
        period: { start, end },
      },
    });
  } catch (error) {
    console.error('Get notification stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  getUserNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  archiveNotification,
  deleteNotification,
  getNotificationSettings,
  updateNotificationSettings,
  registerDevice,
  unregisterDevice,
  sendTestNotification,
  createSystemNotification,
  getNotificationStats,
};
