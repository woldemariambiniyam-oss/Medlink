const Notification = require('../models/Notification');
const NotificationSettings = require('../models/NotificationSettings');
const User = require('../models/User');
const { sendEmail } = require('./emailService');

class NotificationService {
  // Create and send notification
  async createNotification(recipientId, type, title, message, data = {}, options = {}) {
    try {
      const {
        channels = ['in_app'],
        priority = 'medium',
        scheduledFor = null,
        createdBy = null,
      } = options;

      // Get user settings
      let settings = await NotificationSettings.findOne({ userId: recipientId });
      if (!settings) {
        // Create default settings if not exists
        settings = new NotificationSettings({ userId: recipientId });
        await settings.save();
      }

      // Create notification
      const notification = new Notification({
        recipient: recipientId,
        type,
        title,
        message,
        data,
        channels,
        priority,
        scheduledFor,
        createdBy,
      });

      await notification.save();

      // Send notification through enabled channels
      await this.sendNotification(notification, settings);

      return notification;
    } catch (error) {
      console.error('Create notification error:', error);
      throw error;
    }
  }

  // Send notification through channels
  async sendNotification(notification, settings) {
    const promises = [];

    for (const channel of notification.channels) {
      if (settings.shouldSendNotification(notification.type, channel)) {
        switch (channel) {
          case 'in_app':
            // In-app notifications are already created
            break;
          case 'push':
            promises.push(this.sendPushNotification(notification, settings));
            break;
          case 'email':
            promises.push(this.sendEmailNotification(notification, settings));
            break;
          case 'sms':
            promises.push(this.sendSMSNotification(notification, settings));
            break;
        }
      }
    }

    await Promise.allSettled(promises);
  }

  // Send push notification
  async sendPushNotification(notification, settings) {
    try {
      const deviceTokens = settings.channels.push.deviceTokens;

      if (deviceTokens.length === 0) {
        return;
      }

      // Here you would integrate with FCM/APNs
      // For now, we'll simulate the sending
      console.log(`📱 Sending push notification to ${deviceTokens.length} devices:`, {
        title: notification.title,
        message: notification.message,
        type: notification.type,
      });

      // Update notification status
      notification.status.push.sent = true;
      notification.status.push.sentAt = new Date();
      await notification.save();

    } catch (error) {
      console.error('Push notification error:', error);
      notification.status.push.error = error.message;
      await notification.save();
    }
  }

  // Send email notification
  async sendEmailNotification(notification, settings) {
    try {
      const user = await User.findById(notification.recipient);

      if (!user || !user.email) {
        throw new Error('User email not found');
      }

      const emailData = {
        to: user.email,
        subject: notification.title,
        html: this.generateEmailTemplate(notification),
      };

      await sendEmail(emailData);

      // Update notification status
      notification.status.email.sent = true;
      notification.status.email.sentAt = new Date();
      await notification.save();

    } catch (error) {
      console.error('Email notification error:', error);
      notification.status.email.error = error.message;
      await notification.save();
    }
  }

  // Send SMS notification
  async sendSMSNotification(notification, settings) {
    try {
      const user = await User.findById(notification.recipient);

      if (!user || !user.phone) {
        throw new Error('User phone not found');
      }

      // Here you would integrate with SMS service (Twilio, Africa's Talking, etc.)
      console.log(`📱 Sending SMS to ${user.phone}: ${notification.message}`);

      // Update notification status
      notification.status.sms.sent = true;
      notification.status.sms.sentAt = new Date();
      await notification.save();

    } catch (error) {
      console.error('SMS notification error:', error);
      notification.status.sms.error = error.message;
      await notification.save();
    }
  }

  // Generate email template
  generateEmailTemplate(notification) {
    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${notification.title}</title>
          <style>
            body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
            .container { max-width: 600px; margin: 0 auto; padding: 20px; }
            .header { background: #007bff; color: white; padding: 20px; text-align: center; }
            .content { padding: 20px; background: #f9f9f9; }
            .footer { text-align: center; padding: 20px; font-size: 12px; color: #666; }
            .button { display: inline-block; padding: 10px 20px; background: #007bff; color: white; text-decoration: none; border-radius: 5px; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>Medlink</h1>
            </div>
            <div class="content">
              <h2>${notification.title}</h2>
              <p>${notification.message}</p>
              ${this.generateActionButton(notification)}
              <p><a href="${baseUrl}/notifications">View in App</a></p>
            </div>
            <div class="footer">
              <p>This is an automated message from Medlink. Please do not reply to this email.</p>
              <p><a href="${baseUrl}/settings/notifications">Manage Notifications</a></p>
            </div>
          </div>
        </body>
      </html>
    `;
  }

  // Generate action button for email
  generateActionButton(notification) {
    const baseUrl = process.env.FRONTEND_URL || 'http://localhost:3000';

    switch (notification.type) {
      case 'appointment_reminder':
        return `<p><a href="${baseUrl}/appointments/${notification.data.appointmentId}" class="button">View Appointment</a></p>`;
      case 'prescription_ready':
        return `<p><a href="${baseUrl}/prescriptions/${notification.data.prescriptionId}" class="button">View Prescription</a></p>`;
      case 'pharmacy_order_ready':
        return `<p><a href="${baseUrl}/orders/${notification.data.orderId}" class="button">View Order</a></p>`;
      default:
        return '';
    }
  }

  // Bulk create notifications
  async createBulkNotifications(notifications) {
    try {
      const createdNotifications = [];

      for (const notif of notifications) {
        const notification = await this.createNotification(
          notif.recipientId,
          notif.type,
          notif.title,
          notif.message,
          notif.data,
          notif.options
        );
        createdNotifications.push(notification);
      }

      return createdNotifications;
    } catch (error) {
      console.error('Bulk create notifications error:', error);
      throw error;
    }
  }

  // Schedule notification
  async scheduleNotification(recipientId, type, title, message, scheduledFor, data = {}, options = {}) {
    return this.createNotification(recipientId, type, title, message, data, {
      ...options,
      scheduledFor,
    });
  }

  // Process scheduled notifications (to be called by cron job)
  async processScheduledNotifications() {
    try {
      const now = new Date();
      const notifications = await Notification.find({
        scheduledFor: { $lte: now },
        isActive: true,
        'status.inApp': 'unread', // Only process if not sent yet
      });

      for (const notification of notifications) {
        const settings = await NotificationSettings.findOne({ userId: notification.recipient });
        if (settings) {
          await this.sendNotification(notification, settings);
        }
      }

      console.log(`Processed ${notifications.length} scheduled notifications`);
    } catch (error) {
      console.error('Process scheduled notifications error:', error);
    }
  }

  // Clean up expired notifications
  async cleanupExpiredNotifications() {
    try {
      const result = await Notification.cleanupExpired();
      console.log(`Cleaned up ${result.modifiedCount} expired notifications`);
    } catch (error) {
      console.error('Cleanup expired notifications error:', error);
    }
  }

  // Get user notifications
  async getUserNotifications(userId, options = {}) {
    const { page = 1, limit = 20, status = 'unread', archived = false } = options;

    const query = { recipient: userId, isActive: true };

    if (status === 'read') {
      query['status.inApp'] = 'read';
    } else if (status === 'unread') {
      query['status.inApp'] = 'unread';
    } else if (status === 'archived') {
      query['status.inApp'] = 'archived';
    }

    if (!archived) {
      query['status.inApp'] = { $ne: 'archived' };
    }

    const notifications = await Notification.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Notification.countDocuments(query);

    return {
      notifications,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  // Mark notification as read
  async markAsRead(notificationId, userId) {
    const notification = await Notification.findOne({
      _id: notificationId,
      recipient: userId,
    });

    if (!notification) {
      throw new Error('Notification not found');
    }

    return notification.markAsRead();
  }

  // Archive notification
  async archiveNotification(notificationId, userId) {
    const notification = await Notification.findOne({
      _id: notificationId,
      recipient: userId,
    });

    if (!notification) {
      throw new Error('Notification not found');
    }

    return notification.archive();
  }

  // Get unread count
  async getUnreadCount(userId) {
    return Notification.countDocuments({
      recipient: userId,
      'status.inApp': 'unread',
      isActive: true,
    });
  }
}

module.exports = new NotificationService();
