const Pharmacy = require('../models/Pharmacy');
const PharmacyInventory = require('../models/PharmacyInventory');
const PharmacyOrder = require('../models/PharmacyOrder');
const Medicine = require('../models/Medicine');
const Prescription = require('../models/Prescription');
const Patient = require('../models/Patient');
const { sendOrderConfirmation } = require('../utils/emailService');
const { validationResult } = require('express-validator');
const { getIo } = require('../socket');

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

    // Emit real-time update
    try {
      const io = getIo();
      io.to(order.pharmacyId.toString()).emit('orderStatusUpdated', {
        orderId: id,
        orderStatus,
        patientId: order.patientId,
      });
      io.to(order.patientId.toString()).emit('orderStatusUpdated', {
        orderId: id,
        orderStatus,
        pharmacyId: order.pharmacyId,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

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
        sellingPrice: price,
        lastUpdatedBy: req.user._id,
      },
      { new: true, upsert: true }
    ).populate('medicineId', 'name genericName category');

    // Emit real-time update
    try {
      const io = getIo();
      io.to(pharmacyId.toString()).emit('inventoryUpdated', {
        medicineId,
        stockLevel,
        sellingPrice: price,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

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

// Register pharmacy
const registerPharmacy = async (req, res) => {
  try {
    const {
      businessName,
      licenseNumber,
      address,
      coordinates,
      businessPhone,
      businessEmail,
      operatingHours,
      services,
      paymentMethods,
      description,
    } = req.body;

    // Check if license number already exists
    const existingPharmacy = await Pharmacy.findOne({ licenseNumber });
    if (existingPharmacy) {
      return res.status(400).json({
        success: false,
        message: 'Pharmacy with this license number already exists',
      });
    }

    // Check if pharmacy profile already exists
    let pharmacy = await Pharmacy.findById(req.user._id);
    
    if (pharmacy) {
      // Update existing pharmacy
      pharmacy.businessName = businessName;
      pharmacy.licenseNumber = licenseNumber;
      pharmacy.address = {
        ...address,
        coordinates: {
          latitude: coordinates?.latitude || address.coordinates?.latitude,
          longitude: coordinates?.longitude || address.coordinates?.longitude,
        },
      };
      pharmacy.businessPhone = businessPhone;
      pharmacy.businessEmail = businessEmail;
      pharmacy.operatingHours = operatingHours || {};
      pharmacy.services = services || [];
      pharmacy.paymentMethods = paymentMethods || [];
      pharmacy.description = description;
    } else {
      // Create new pharmacy profile (user already exists, just add pharmacy fields)
      // Since Pharmacy is a discriminator of User, we need to update the existing user
      pharmacy = await Pharmacy.findByIdAndUpdate(
        req.user._id,
        {
          businessName,
          licenseNumber,
          address: {
            ...address,
            coordinates: {
              latitude: coordinates?.latitude || address.coordinates?.latitude,
              longitude: coordinates?.longitude || address.coordinates?.longitude,
            },
          },
          businessPhone,
          businessEmail,
          operatingHours: operatingHours || {},
          services: services || [],
          paymentMethods: paymentMethods || [],
          description,
          isVerified: false,
        },
        { new: true }
      );
    }

    await pharmacy.save();

    res.status(201).json({
      success: true,
      message: 'Pharmacy registered successfully. Awaiting verification.',
      data: pharmacy,
    });
  } catch (error) {
    console.error('Register pharmacy error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update pharmacy profile
const updatePharmacyProfile = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    // Verify pharmacy ownership or admin
    const pharmacy = await Pharmacy.findById(id);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: 'Pharmacy not found',
      });
    }

    if (pharmacy._id.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this pharmacy',
      });
    }

    // Update pharmacy
    Object.keys(updateData).forEach(key => {
      if (updateData[key] !== undefined) {
        pharmacy[key] = updateData[key];
      }
    });

    await pharmacy.save();

    res.json({
      success: true,
      message: 'Pharmacy profile updated successfully',
      data: pharmacy,
    });
  } catch (error) {
    console.error('Update pharmacy profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Verify pharmacy (admin only)
const verifyPharmacy = async (req, res) => {
  try {
    const { id } = req.params;
    const { verified, verificationNotes } = req.body;

    const pharmacy = await Pharmacy.findById(id);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: 'Pharmacy not found',
      });
    }

    pharmacy.isVerified = verified;
    if (verificationNotes) {
      pharmacy.verificationDocuments.push({
        type: 'verification',
        verifiedAt: new Date(),
        verifiedBy: req.user._id,
      });
    }

    await pharmacy.save();

    res.json({
      success: true,
      message: `Pharmacy ${verified ? 'verified' : 'unverified'} successfully`,
      data: pharmacy,
    });
  } catch (error) {
    console.error('Verify pharmacy error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get inventory alerts
const getInventoryAlerts = async (req, res) => {
  try {
    const { pharmacyId } = req.params;

    // Verify pharmacy access
    if (req.user.role !== 'pharmacy' && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    // Get all inventory items
    const allInventory = await PharmacyInventory.find({
      pharmacyId,
      status: 'active',
    })
      .populate('medicineId', 'name genericName category')
      .sort({ stockLevel: 1, expiryDate: 1 });

    // Filter for alerts
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const inventory = allInventory.filter(item => 
      item.stockLevel <= item.reorderLevel || // Low stock
      item.expiryDate <= thirtyDaysFromNow // Expiring soon
    );

    const alerts = inventory.map(item => ({
      type: item.stockLevel <= item.reorderLevel ? 'low_stock' : 'expiring_soon',
      medicine: item.medicineId,
      currentStock: item.stockLevel,
      reorderLevel: item.reorderLevel,
      expiryDate: item.expiryDate,
      batchNumber: item.batchNumber,
    }));

    res.json({
      success: true,
      data: alerts,
    });
  } catch (error) {
    console.error('Get inventory alerts error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Create order from prescription
const createOrderFromPrescription = async (req, res) => {
  try {
    const { pharmacyId, prescriptionId, deliveryOption } = req.body;

    const prescription = await Prescription.findById(prescriptionId)
      .populate('medications.medicineId');
    
    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: 'Prescription not found',
      });
    }

    // Verify prescription belongs to patient
    if (prescription.patientId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to use this prescription',
      });
    }

    // Check prescription status
    if (prescription.status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Prescription is not active',
      });
    }

    const pharmacy = await Pharmacy.findById(pharmacyId);
    if (!pharmacy) {
      return res.status(404).json({
        success: false,
        message: 'Pharmacy not found',
      });
    }

    // Validate medications and check inventory
    let subtotal = 0;
    const validatedItems = [];

    for (const med of prescription.medications) {
      const inventory = await PharmacyInventory.findOne({
        pharmacyId,
        medicineId: med.medicineId,
        status: 'active',
      });

      if (!inventory || inventory.stockLevel < med.quantity) {
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${med.name}`,
        });
      }

      const totalPrice = inventory.sellingPrice * med.quantity;
      validatedItems.push({
        medicineId: med.medicineId,
        name: med.name,
        quantity: med.quantity,
        unitPrice: inventory.sellingPrice,
        totalPrice,
        requiresPrescription: true,
      });

      subtotal += totalPrice;
    }

    // Calculate delivery fee
    let deliveryFee = 0;
    if (deliveryOption === 'delivery' && pharmacy.delivery?.isAvailable) {
      deliveryFee = pharmacy.delivery.fee || 0;
    }

    const tax = subtotal * 0.15;
    const totalAmount = subtotal + deliveryFee + tax;

    const order = new PharmacyOrder({
      patientId: req.user._id,
      pharmacyId,
      prescriptionId,
      items: validatedItems,
      orderType: deliveryOption === 'delivery' ? 'delivery' : 'pickup',
      deliveryFee,
      subtotal,
      tax,
      totalAmount,
      paymentMethod: 'cash', // Default, can be updated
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

    // Emit real-time update
    try {
      const io = getIo();
      io.to(pharmacyId.toString()).emit('newOrder', {
        orderId: order._id,
        patientId: req.user._id,
        totalAmount,
      });
      io.to(req.user._id.toString()).emit('orderCreated', {
        orderId: order._id,
        pharmacyId,
        totalAmount,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

    res.status(201).json({
      success: true,
      message: 'Order created from prescription successfully',
      data: order,
    });
  } catch (error) {
    console.error('Create order from prescription error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Cancel order
const cancelOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const order = await PharmacyOrder.findById(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    // Verify authorization
    if (order.patientId.toString() !== req.user._id.toString() && 
        req.user.role !== 'pharmacy' && 
        req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    // Check if order can be cancelled
    if (['delivered', 'cancelled', 'refunded'].includes(order.orderStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Order cannot be cancelled',
      });
    }

    // Restore inventory if order was confirmed
    if (['confirmed', 'preparing'].includes(order.orderStatus)) {
      for (const item of order.items) {
        await PharmacyInventory.findOneAndUpdate(
          { pharmacyId: order.pharmacyId, medicineId: item.medicineId },
          { $inc: { stockLevel: item.quantity } }
        );
      }
    }

    order.orderStatus = 'cancelled';
    order.pharmacistNotes = reason || 'Order cancelled by user';
    await order.save();

    // Emit real-time update
    try {
      const io = getIo();
      io.to(order.pharmacyId.toString()).emit('orderCancelled', {
        orderId: id,
        patientId: order.patientId,
      });
      io.to(order.patientId.toString()).emit('orderCancelled', {
        orderId: id,
        pharmacyId: order.pharmacyId,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

    res.json({
      success: true,
      message: 'Order cancelled successfully',
      data: order,
    });
  } catch (error) {
    console.error('Cancel order error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Add medicine to catalog
const addMedicineToCatalog = async (req, res) => {
  try {
    const { name, genericName, category, dosageForm, strength, manufacturer, description } = req.body;

    // Check if medicine already exists
    const existingMedicine = await Medicine.findOne({ name });
    if (existingMedicine) {
      return res.status(400).json({
        success: false,
        message: 'Medicine already exists in catalog',
      });
    }

    const medicine = new Medicine({
      name,
      genericName,
      category,
      dosageForm,
      strength,
      manufacturer,
      description,
      createdBy: req.user._id,
    });

    await medicine.save();

    res.status(201).json({
      success: true,
      message: 'Medicine added to catalog successfully',
      data: medicine,
    });
  } catch (error) {
    console.error('Add medicine to catalog error:', error);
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
  registerPharmacy,
  searchPharmacies,
  getPharmacyProfile,
  updatePharmacyProfile,
  verifyPharmacy,
  createPharmacyOrder,
  createOrderFromPrescription,
  getPatientOrders,
  getPharmacyOrders,
  updateOrderStatus,
  cancelOrder,
  getPharmacyInventory,
  updateInventory,
  getInventoryAlerts,
  addMedicineToCatalog,
};
