const Pharmacy = require('../models/Pharmacy');
const PharmacyInventory = require('../models/PharmacyInventory');
const PharmacyOrder = require('../models/PharmacyOrder');
const Medicine = require('../models/Medicine');
const { sendOrderConfirmation } = require('../utils/emailService');
const { validationResult } = require('express-validator');

// Search pharmacies
const searchPharmacies = async (req, res) => {
  try {
    const {
      query,
      location,
      services,
      openNow,
      delivery,
      page = 1,
      limit = 10,
      lat,
      lng,
      radius = 10,
    } = req.query;

    let searchQuery = { isVerified: true, isActive: true };

    // Text search
    if (query) {
      searchQuery.$text = { $search: query };
    }

    // Location filter
    if (location) {
      searchQuery['address.city'] = new RegExp(location, 'i');
    }

    // Services filter
    if (services) {
      const serviceArray = services.split(',');
      searchQuery.services = { $in: serviceArray };
    }

    // Delivery filter
    if (delivery === 'true') {
      searchQuery['delivery.isAvailable'] = true;
    }

    // Open now filter
    if (openNow === 'true') {
      const now = new Date();
      const dayOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][now.getDay()];
      const currentTime = now.toTimeString().slice(0, 5);

      searchQuery[`operatingHours.${dayOfWeek}.isOpen`] = true;
      searchQuery[`operatingHours.${dayOfWeek}.open`] = { $lte: currentTime };
      searchQuery[`operatingHours.${dayOfWeek}.close`] = { $gte: currentTime };
    }

    // Geospatial search
    if (lat && lng) {
      const coordinates = [parseFloat(lng), parseFloat(lat)];
      const radiusInMeters = parseFloat(radius) * 1000;

      searchQuery['address.coordinates'] = {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates,
          },
          $maxDistance: radiusInMeters,
        },
      };
    }

    const pharmacies = await Pharmacy.find(searchQuery)
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpires')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Pharmacy.countDocuments(searchQuery);

    // Add distance calculation if coordinates provided
    if (lat && lng) {
      pharmacies.forEach(pharmacy => {
        if (pharmacy.address?.coordinates) {
          pharmacy._doc.distance = calculateDistance(
            lat, lng,
            pharmacy.address.coordinates.latitude,
            pharmacy.address.coordinates.longitude
          );
        }
      });
    }

    res.json({
      success: true,
      data: pharmacies,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Search pharmacies error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get pharmacy profile
const getPharmacyProfile = async (req, res) => {
  try {
    const { id } = req.params;

    const pharmacy = await Pharmacy.findById(id)
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpires');

    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: 'Pharmacy not found',
      });
    }

    res.json({
      success: true,
      data: pharmacy,
    });
  } catch (error) {
    console.error('Get pharmacy profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Create pharmacy order
const createPharmacyOrder = async (req, res) => {
  try {
    const {
      pharmacyId,
      items,
      orderType,
      deliveryAddress,
      paymentMethod,
      specialInstructions,
      prescriptionId,
    } = req.body;

    // Validate pharmacy exists
    const pharmacy = await Pharmacy.findById(pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: 'Pharmacy not found',
      });
    }

    // Validate items and calculate totals
    let subtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      const medicine = await Medicine.findById(item.medicineId);
      if (!medicine) {
        return res.status(400).json({
          success: false,
          message: `Medicine ${item.name} not found`,
        });
      }

      // Check inventory
      const inventory = await PharmacyInventory.findOne({
        pharmacyId,
        medicineId: item.medicineId,
        status: 'active',
      });

      if (!inventory || inventory.stockLevel < item.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${medicine.name}`,
        });
      }

      const unitPrice = inventory.price || medicine.price || 0;
      const totalPrice = unitPrice * item.quantity;

      validatedItems.push({
        medicineId: item.medicineId,
        name: medicine.name,
        quantity: item.quantity,
        unitPrice,
        totalPrice,
        requiresPrescription: medicine.requiresPrescription,
      });

      subtotal += totalPrice;
    }

    // Check prescription requirement
    if (validatedItems.some(item => item.requiresPrescription) && !prescriptionId) {
      return res.status(400).json({
        success: false,
        message: 'Prescription required for prescription medicines',
      });
    }

    // Calculate delivery fee
    let deliveryFee = 0;
    if (orderType === 'delivery' && pharmacy.delivery?.isAvailable) {
      deliveryFee = pharmacy.delivery.fee || 0;
    }

    const tax = subtotal * 0.15; // 15% tax
    const totalAmount = subtotal + deliveryFee + tax;

    const order = new PharmacyOrder({
      patientId: req.user._id,
      pharmacyId,
      prescriptionId,
      items: validatedItems,
      orderType,
      deliveryAddress: orderType === 'delivery' ? deliveryAddress : undefined,
      deliveryFee,
      subtotal,
      tax,
      totalAmount,
      paymentMethod,
      specialInstructions,
      createdBy: req.user._id,
    });

    await order.save();

    // Update inventory
    for (const item of validatedItems) {
      await PharmacyInventory.findOneAndUpdate(
        { pharmacyId, medicineId: item.medicineId },
        { $inc: { stockLevel: -item.quantity } }
      );
    }

    // Send confirmation email
    const patient = await Patient.findOne({ userId: req.user._id }).select('profile.email');
    if (patient?.profile?.email) {
      await sendOrderConfirmation(patient.profile.email, {
        orderId: order._id,
        pharmacyName: pharmacy.businessName,
        totalAmount,
        items: validatedItems,
      });
    }

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: order,
    });
  } catch (error) {
    console.error('Create pharmacy order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get patient orders
const getPatientOrders = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;

    const query = { patientId: req.user._id };

    if (status) {
      query.orderStatus = status;
    }

    const orders = await PharmacyOrder.find(query)
      .populate('pharmacyId', 'businessName address phone')
      .populate('items.medicineId', 'name genericName category')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await PharmacyOrder.countDocuments(query);

    res.json({
      success: true,
      data: orders,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get patient orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get pharmacy orders (for pharmacy staff)
const getPharmacyOrders = async (req, res) => {
  try {
    const { pharmacyId } = req.params;
    const { status, page = 1, limit = 10 } = req.query;

    // Verify pharmacy access
    if (req.user.role !== 'pharmacy' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    const query = { pharmacyId };

    if (status) {
      query.orderStatus = status;
    }

    const orders = await PharmacyOrder.find(query)
      .populate('patientId', 'profile.firstName profile.lastName')
      .populate('items.medicineId', 'name genericName category')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await PharmacyOrder.countDocuments(query);

    res.json({
      success: true,
      data: orders,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get pharmacy orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update order status
const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { orderStatus, pharmacistNotes } = req.body;

    const order = await PharmacyOrder.findById(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    // Verify pharmacy access
    if (req.user.role !== 'pharmacy' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    order.orderStatus = orderStatus;
    if (pharmacistNotes) {
      order.pharmacistNotes = pharmacistNotes;
    }

    if (orderStatus === 'delivered') {
      order.actualDeliveryTime = new Date();
    }

    await order.save();

    res.json({
      success: true,
      message: 'Order status updated successfully',
      data: order,
    });
  } catch (error) {
    console.error('Update order status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get pharmacy inventory
const getPharmacyInventory = async (req, res) => {
  try {
    const { pharmacyId } = req.params;
    const { medicineId, lowStock } = req.query;

    // Verify pharmacy access
    if (req.user.role !== 'pharmacy' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    const query = { pharmacyId, status: 'active' };

    if (medicineId) {
      query.medicineId = medicineId;
    }

    if (lowStock === 'true') {
      query.stockLevel = { $lt: 10 }; // Low stock threshold
    }

    const inventory = await PharmacyInventory.find(query)
      .populate('medicineId', 'name genericName category dosageForm strength requiresPrescription')
      .sort({ stockLevel: 1 }); // Show low stock first

    res.json({
      success: true,
      data: inventory,
    });
  } catch (error) {
    console.error('Get pharmacy inventory error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update inventory
const updateInventory = async (req, res) => {
  try {
    const { pharmacyId } = req.params;
    const { medicineId, stockLevel, price } = req.body;

    // Verify pharmacy access
    if (req.user.role !== 'pharmacy' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    const inventory = await PharmacyInventory.findOneAndUpdate(
      { pharmacyId, medicineId },
      {
        stockLevel,
        price,
        lastUpdated: new Date(),
      },
      { new: true, upsert: true }
    ).populate('medicineId', 'name genericName category');

    res.json({
      success: true,
      message: 'Inventory updated successfully',
      data: inventory,
    });
  } catch (error) {
    console.error('Update inventory error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Helper function to calculate distance
const calculateDistance = (lat1, lng1, lat2, lng2) => {
  const R = 6371; // Earth's radius in kilometers
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng/2) * Math.sin(dLng/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
};

module.exports = {
  searchPharmacies,
  getPharmacyProfile,
  createPharmacyOrder,
  getPatientOrders,
  getPharmacyOrders,
  updateOrderStatus,
  getPharmacyInventory,
  updateInventory,
};
