const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  orderId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    refPath: 'orderType',
  },
  orderType: {
    type: String,
    required: true,
    enum: ['appointment', 'pharmacy_order', 'subscription', 'other'],
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
  },
  currency: {
    type: String,
    default: 'ETB',
    enum: ['ETB', 'USD'],
  },
  paymentMethod: {
    type: String,
    required: true,
    enum: ['chapa', 'card', 'mobile_money', 'cash', 'bank_transfer', 'insurance'],
  },
  paymentProvider: {
    type: String,
    enum: ['chapa', 'stripe', 'paypal', 'other'],
  },
  transactionId: {
    type: String,
    unique: true,
    sparse: true,
  },
  externalTransactionId: {
    type: String, // Chapa transaction ID
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', 'cancelled', 'refunded', 'partially_refunded'],
    default: 'pending',
  },
  payerInfo: {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: String,
    email: String,
    phone: String,
  },
  paymentDetails: {
    cardLast4: String,
    cardBrand: String,
    mobileProvider: String,
    accountNumber: String,
  },
  fees: {
    processingFee: {
      type: Number,
      default: 0,
    },
    platformFee: {
      type: Number,
      default: 0,
    },
  },
  refundAmount: {
    type: Number,
    default: 0,
    min: 0,
  },
  refundReason: String,
  refundedAt: Date,
  refundedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  receiptUrl: String,
  invoiceUrl: String,
  metadata: {
    type: mongoose.Schema.Types.Mixed,
  },
  webhookData: {
    type: mongoose.Schema.Types.Mixed,
  },
  failureReason: String,
  attempts: {
    type: Number,
    default: 1,
  },
  processedAt: Date,
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
paymentSchema.index({ orderId: 1, orderType: 1 });
paymentSchema.index({ transactionId: 1 });
paymentSchema.index({ 'payerInfo.userId': 1, createdAt: -1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ paymentMethod: 1 });

// Pre-save middleware to generate transaction ID
paymentSchema.pre('save', function(next) {
  if (this.isNew && !this.transactionId) {
    this.transactionId = 'TXN-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5).toUpperCase();
  }
  next();
});

module.exports = mongoose.model('Payment', paymentSchema);
