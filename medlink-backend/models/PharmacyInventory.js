const mongoose = require('mongoose');

const pharmacyInventorySchema = new mongoose.Schema({
  pharmacyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Pharmacy',
    required: true,
  },
  medicineId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Medicine',
    required: true,
  },
  stockLevel: {
    type: Number,
    required: true,
    min: 0,
  },
  reorderLevel: {
    type: Number,
    required: true,
    min: 0,
  },
  batchNumber: {
    type: String,
    required: true,
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  unitPrice: {
    type: Number,
    required: true,
    min: 0,
  },
  sellingPrice: {
    type: Number,
    required: true,
    min: 0,
  },
  supplier: {
    name: String,
    contact: String,
    purchaseDate: Date,
    invoiceNumber: String,
  },
  location: {
    aisle: String,
    shelf: String,
    bin: String,
  },
  status: {
    type: String,
    enum: ['active', 'expired', 'discontinued', 'out_of_stock'],
    default: 'active',
  },
  lastUpdatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, {
  timestamps: true,
});

// Indexes for efficient queries
pharmacyInventorySchema.index({ pharmacyId: 1, medicineId: 1 }, { unique: true });
pharmacyInventorySchema.index({ pharmacyId: 1, stockLevel: 1 });
pharmacyInventorySchema.index({ pharmacyId: 1, expiryDate: 1 });
pharmacyInventorySchema.index({ status: 1 });

module.exports = mongoose.model('PharmacyInventory', pharmacyInventorySchema);
