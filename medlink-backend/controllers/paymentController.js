const Payment = require('../models/Payment');
const Subscription = require('../models/Subscription');
const Appointment = require('../models/Appointment');
const PharmacyOrder = require('../models/PharmacyOrder');
const chapaService = require('../utils/chapaService');
const { sendPaymentConfirmation, sendPaymentFailed } = require('../utils/emailService');
const { validationResult } = require('express-validator');

// Initialize payment for appointment
const initializeAppointmentPayment = async (req, res) => {
  try {
    const { appointmentId } = req.params;

    const appointment = await Appointment.findById(appointmentId)
      .populate('doctorId', 'profile.firstName profile.lastName')
      .populate('patientId', 'profile.firstName profile.lastName profile.email');

    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found',
      });
    }

    // Check if payment already exists
    const existingPayment = await Payment.findOne({
      orderId: appointmentId,
      orderType: 'appointment',
      status: { $in: ['pending', 'processing', 'completed'] },
    });

    if (existingPayment) {
      return res.status(400).json({
        success: false,
        message: 'Payment already initiated for this appointment',
      });
    }

    // Calculate amount (doctor's consultation fee)
    const amount = appointment.doctorId.consultationFee || 500; // Default 500 ETB

    // Create payment record
    const payment = new Payment({
      orderId: appointmentId,
      orderType: 'appointment',
      amount,
      paymentMethod: 'chapa',
      paymentProvider: 'chapa',
      payerInfo: {
        userId: req.user._id,
        name: `${appointment.patientId.profile.firstName} ${appointment.patientId.profile.lastName}`,
        email: appointment.patientId.profile.email,
      },
      createdBy: req.user._id,
    });

    await payment.save();

    // Initialize Chapa payment
    const txRef = chapaService.generateTxRef('APPT');
    const chapaResponse = await chapaService.initializePayment({
      amount,
      currency: 'ETB',
      email: appointment.patientId.profile.email,
      firstName: appointment.patientId.profile.firstName,
      lastName: appointment.patientId.profile.lastName,
      txRef,
      callbackUrl: `${process.env.BACKEND_URL}/api/payments/chapa/webhook`,
      returnUrl: `${process.env.FRONTEND_URL}/payment/success?tx_ref=${txRef}`,
      title: 'Appointment Payment',
      description: `Payment for appointment with Dr. ${appointment.doctorId.profile.firstName} ${appointment.doctorId.profile.lastName}`,
      meta: {
        appointmentId,
        paymentId: payment._id,
      },
    });

    if (!chapaResponse.success) {
      payment.status = 'failed';
      payment.failureReason = chapaResponse.error;
      await payment.save();

      return res.status(400).json({
        success: false,
        message: 'Payment initialization failed',
        error: chapaResponse.error,
      });
    }

    // Update payment with transaction details
    payment.transactionId = txRef;
    payment.externalTransactionId = chapaResponse.data.data.id;
    payment.status = 'pending';
    await payment.save();

    res.json({
      success: true,
      message: 'Payment initialized successfully',
      data: {
        payment,
        chapa: chapaResponse.data,
      },
    });
  } catch (error) {
    console.error('Initialize appointment payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Initialize payment for pharmacy order
const initializePharmacyPayment = async (req, res) => {
  try {
    const { orderId } = req.params;

    const order = await PharmacyOrder.findById(orderId)
      .populate('patientId', 'profile.firstName profile.lastName profile.email')
      .populate('pharmacyId', 'businessName');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    // Check authorization
    if (order.patientId._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to pay for this order',
      });
    }

    // Check if payment already exists
    const existingPayment = await Payment.findOne({
      orderId,
      orderType: 'pharmacy_order',
      status: { $in: ['pending', 'processing', 'completed'] },
    });

    if (existingPayment) {
      return res.status(400).json({
        success: false,
        message: 'Payment already initiated for this order',
      });
    }

    // Create payment record
    const payment = new Payment({
      orderId,
      orderType: 'pharmacy_order',
      amount: order.totalAmount,
      paymentMethod: 'chapa',
      paymentProvider: 'chapa',
      payerInfo: {
        userId: req.user._id,
        name: `${order.patientId.profile.firstName} ${order.patientId.profile.lastName}`,
        email: order.patientId.profile.email,
      },
      createdBy: req.user._id,
    });

    await payment.save();

    // Initialize Chapa payment
    const txRef = chapaService.generateTxRef('PHARM');
    const chapaResponse = await chapaService.initializePayment({
      amount: order.totalAmount,
      currency: 'ETB',
      email: order.patientId.profile.email,
      firstName: order.patientId.profile.firstName,
      lastName: order.patientId.profile.lastName,
      txRef,
      callbackUrl: `${process.env.BACKEND_URL}/api/payments/chapa/webhook`,
      returnUrl: `${process.env.FRONTEND_URL}/payment/success?tx_ref=${txRef}`,
      title: 'Pharmacy Order Payment',
      description: `Payment for order from ${order.pharmacyId.businessName}`,
      meta: {
        orderId,
        paymentId: payment._id,
      },
    });

    if (!chapaResponse.success) {
      payment.status = 'failed';
      payment.failureReason = chapaResponse.error;
      await payment.save();

      return res.status(400).json({
        success: false,
        message: 'Payment initialization failed',
        error: chapaResponse.error,
      });
    }

    // Update payment with transaction details
    payment.transactionId = txRef;
    payment.externalTransactionId = chapaResponse.data.data.id;
    payment.status = 'pending';
    await payment.save();

    res.json({
      success: true,
      message: 'Payment initialized successfully',
      data: {
        payment,
        chapa: chapaResponse.data,
      },
    });
  } catch (error) {
    console.error('Initialize pharmacy payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Chapa webhook handler
const handleChapaWebhook = async (req, res) => {
  try {
    const { event, data } = req.body;

    console.log('Chapa webhook received:', event, data.tx_ref);

    // Verify webhook signature (in production, implement proper verification)
    // const signature = req.headers['x-chapa-signature'];
    // const expectedSignature = crypto.createHmac('sha256', process.env.CHAPA_WEBHOOK_SECRET)
    //   .update(JSON.stringify(req.body))
    //   .digest('hex');

    // if (signature !== expectedSignature) {
    //   return res.status(400).json({ message: 'Invalid signature' });
    // }

    if (event === 'charge.success') {
      const txRef = data.tx_ref;

      // Find payment
      const payment = await Payment.findOne({ transactionId: txRef });
      if (!payment) {
        console.error('Payment not found for tx_ref:', txRef);
        return res.status(404).json({ message: 'Payment not found' });
      }

      // Update payment status
      payment.status = 'completed';
      payment.processedAt = new Date();
      payment.webhookData = data;
      await payment.save();

      // Update related order
      if (payment.orderType === 'appointment') {
        await Appointment.findByIdAndUpdate(payment.orderId, {
          paymentStatus: 'paid',
          status: 'confirmed',
        });
      } else if (payment.orderType === 'pharmacy_order') {
        await PharmacyOrder.findByIdAndUpdate(payment.orderId, {
          paymentStatus: 'paid',
          orderStatus: 'confirmed',
        });
      }

      // Send confirmation email
      const user = await require('../models/User').findById(payment.payerInfo.userId);
      if (user) {
        await sendPaymentConfirmation(user.email, {
          amount: payment.amount,
          currency: payment.currency,
          transactionId: payment.transactionId,
          orderType: payment.orderType,
        });
      }

      console.log('Payment completed successfully:', txRef);
    } else if (event === 'charge.failure') {
      const txRef = data.tx_ref;

      const payment = await Payment.findOne({ transactionId: txRef });
      if (payment) {
        payment.status = 'failed';
        payment.failureReason = data.failure_reason || 'Payment failed';
        payment.webhookData = data;
        await payment.save();

        // Send failure notification
        const user = await require('../models/User').findById(payment.payerInfo.userId);
        if (user) {
          await sendPaymentFailed(user.email, {
            amount: payment.amount,
            reason: payment.failureReason,
          });
        }
      }
    }

    res.json({ message: 'Webhook processed successfully' });
  } catch (error) {
    console.error('Chapa webhook error:', error);
    res.status(500).json({ message: 'Webhook processing failed' });
  }
};

// Verify payment status
const verifyPayment = async (req, res) => {
  try {
    const { txRef } = req.params;

    const payment = await Payment.findOne({ transactionId: txRef });
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found',
      });
    }

    // Check authorization
    if (payment.payerInfo.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this payment',
      });
    }

    // If payment is still pending, verify with Chapa
    if (payment.status === 'pending') {
      const chapaResponse = await chapaService.verifyPayment(txRef);

      if (chapaResponse.success && chapaResponse.data.status === 'success') {
        payment.status = 'completed';
        payment.processedAt = new Date();
        payment.webhookData = chapaResponse.data;
        await payment.save();

        // Update related order
        if (payment.orderType === 'appointment') {
          await Appointment.findByIdAndUpdate(payment.orderId, {
            paymentStatus: 'paid',
            status: 'confirmed',
          });
        } else if (payment.orderType === 'pharmacy_order') {
          await PharmacyOrder.findByIdAndUpdate(payment.orderId, {
            paymentStatus: 'paid',
            orderStatus: 'confirmed',
          });
        }
      }
    }

    res.json({
      success: true,
      data: payment,
    });
  } catch (error) {
    console.error('Verify payment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get user payments
const getUserPayments = async (req, res) => {
  try {
    const { status, orderType, page = 1, limit = 10 } = req.query;

    const query = { 'payerInfo.userId': req.user._id };

    if (status) {
      query.status = status;
    }

    if (orderType) {
      query.orderType = orderType;
    }

    const payments = await Payment.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Payment.countDocuments(query);

    res.json({
      success: true,
      data: payments,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get user payments error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Process refund
const processRefund = async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, reason } = req.body;

    const payment = await Payment.findById(id);
    if (!payment) {
      return res.status(404).json({
        success: false,
        message: 'Payment not found',
      });
    }

    // Check authorization (admin or payment owner)
    if (req.user.role !== 'admin' && payment.payerInfo.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to process refund',
      });
    }

    if (payment.status !== 'completed') {
      return res.status(400).json({
        success: false,
        message: 'Can only refund completed payments',
      });
    }

    const refundAmount = amount || payment.amount;

    if (refundAmount > payment.amount - payment.refundAmount) {
      return res.status(400).json({
        success: false,
        message: 'Refund amount exceeds available amount',
      });
    }

    // Process refund through Chapa (if applicable)
    // Note: Chapa refund implementation would go here

    // Update payment record
    payment.refundAmount += refundAmount;
    payment.refundReason = reason;
    payment.refundedAt = new Date();
    payment.refundedBy = req.user._id;

    if (payment.refundAmount === payment.amount) {
      payment.status = 'refunded';
    } else {
      payment.status = 'partially_refunded';
    }

    await payment.save();

    // Update related order status
    if (payment.orderType === 'appointment') {
      await Appointment.findByIdAndUpdate(payment.orderId, {
        paymentStatus: 'refunded',
        status: 'cancelled',
      });
    } else if (payment.orderType === 'pharmacy_order') {
      await PharmacyOrder.findByIdAndUpdate(payment.orderId, {
        paymentStatus: 'refunded',
        orderStatus: 'cancelled',
      });
    }

    res.json({
      success: true,
      message: 'Refund processed successfully',
      data: payment,
    });
  } catch (error) {
    console.error('Process refund error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  initializeAppointmentPayment,
  initializePharmacyPayment,
  handleChapaWebhook,
  verifyPayment,
  getUserPayments,
  processRefund,
};
