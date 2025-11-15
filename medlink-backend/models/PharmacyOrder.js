const mongoose = require('mongoose');

const pharmacyOrderSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  pharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
  },
  prescriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Prescription',
  },
  items: [{
    medicineId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    totalPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    requiresPrescription: {
      type: Boolean,
      default: false,
    },
  }],
  orderType: {
    type: String,
    enum: ['prescription_fill', 'over_the_counter', 'delivery', 'pickup'],
    required: true,
  },
  deliveryAddress: {
    street: String,
    city: String,
    state: String,
    zipCode: String,
    coordinates: {
      latitude: Number,
      longitude: Number,
    },
  },
  deliveryFee: {
    type: Number,
    default: 0,
    min: 0,
  },
  subtotal: {
    type: Number,
    required: true,
    min: 0,
  },
  tax: {
    type: Number,
    default: 0,
    min: 0,
  },
  totalAmount: {
    type: Number,
    required: true,
    min: 0,
  },
  currency: {
    type: String,
    default: 'ETB',
  },
  paymentMethod: {
    type: String,
    enum: ['cash', 'card', 'mobile_money', 'insurance'],
    required: true,
  },
  paymentStatus: {
    type: String,
    enum: ['pending', 'paid', 'failed', 'refunded'],
    default: 'pending',
  },
  orderStatus: {
    type: String,
    enum: [
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery',
      'delivered',
      'cancelled',
      'refunded',
    ],
    default: 'pending',
  },
  estimatedDeliveryTime: Date,
  actualDeliveryTime: Date,
  specialInstructions: {
    type: String,
    maxlength: 500,
  },
  pharmacistNotes: {
    type: String,
    maxlength: 500,
  },
  assignedPharmacist: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  trackingNumber: {
    type: String,
    unique: true,
    sparse: true,
  },
  insuranceInfo: {
    provider: String,
    policyNumber: String,
    coverageAmount: Number,
    copay: Number,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
pharmacyOrderSchema.index({ patientId: 1, createdAt: -1 });
pharmacyOrderSchema.index({ pharmacyId: 1, orderStatus: 1, createdAt: -1 });
pharmacyOrderSchema.index({ trackingNumber: 1 });
pharmacyOrderSchema.index({ orderStatus: 1 });
pharmacyOrderSchema.index({ paymentStatus: 1 });

// Generate tracking number before saving
pharmacyOrderSchema.pre('save', function(next) {
  if (this.isNew && !this.trackingNumber) {
    this.trackingNumber = 'ORD-' + Date.now() + '-' + Math.random().toString(36).substr(2, 5).toUpperCase();
  }
  next();
});

module.exports = mongoose.model('PharmacyOrder', pharmacyOrderSchema);
