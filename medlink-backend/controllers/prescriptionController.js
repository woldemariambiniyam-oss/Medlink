const Prescription = require('../models/Prescription');
const Medicine = require('../models/Medicine');
const PharmacyInventory = require('../models/PharmacyInventory');
const Doctor = require('../models/Doctor');
const Patient = require('../models/Patient');
const { sendVerificationEmail } = require('../utils/emailService');
const { uploadToS3 } = require('../utils/fileUpload');
const PDFDocument = require('pdfkit');
const crypto = require('crypto');

// Create prescription
const createPrescription = async (req, res) => {
  try {
    const { doctorId, patientId, medications, instructions, expiryDate } = req.body;

    // Validate medications exist and are available
    for (const med of medications) {
      const medicine = await Medicine.findById(med.medicineId);
      if (!medicine) {
        return res.status(400).json({
          success: false,
          message: `Medicine ${med.name} not found`,
        });
      }
    }

    // Generate digital signature (simplified - in production use proper signing)
    const signatureData = `${doctorId}-${patientId}-${Date.now()}-${JSON.stringify(medications)}`;
    const digitalSignature = crypto.createHash('sha256').update(signatureData).digest('hex');

    const prescription = new Prescription({
      doctorId,
      patientId,
      medications,
      instructions,
      expiryDate: new Date(expiryDate),
      status: 'active',
      digitalSignature,
      createdBy: req.user._id,
    });

    await prescription.save();

    // Generate PDF
    const pdfBuffer = await generatePrescriptionPDF(prescription);
    const pdfUrl = await uploadToS3({
      buffer: pdfBuffer,
      originalname: `prescription-${prescription._id}.pdf`,
      mimetype: 'application/pdf',
    }, 'prescriptions');

    prescription.pdfUrl = pdfUrl.url;
    await prescription.save();

    res.status(201).json({
      success: true,
      message: 'Prescription created successfully',
      data: prescription,
    });
  } catch (error) {
    console.error('Create prescription error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get prescription by ID
const getPrescription = async (req, res) => {
  try {
    const { id } = req.params;

    const prescription = await Prescription.findById(id)
      .populate('doctorId', 'profile.firstName profile.lastName licenseNumber')
      .populate('patientId', 'profile.firstName profile.lastName')
      .populate('medications.medicineId', 'name genericName category dosageForm strength')
      .populate('filledBy.pharmacyId', 'businessName')
      .populate('filledBy.pharmacistId', 'profile.firstName profile.lastName');

    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: 'Prescription not found',
      });
    }

    // Check authorization - doctor, patient, or pharmacy
    const isAuthorized = (
      prescription.doctorId._id.toString() === req.user._id.toString() ||
      prescription.patientId._id.toString() === req.user._id.toString() ||
      req.user.role === 'pharmacy' ||
      req.user.role === 'admin'
    );

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this prescription',
      });
    }

    res.json({
      success: true,
      data: prescription,
    });
  } catch (error) {
    console.error('Get prescription error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get patient prescriptions
const getPatientPrescriptions = async (req, res) => {
  try {
    const { patientId } = req.params;
    const { status, page = 1, limit = 10 } = req.query;

    const query = { patientId };

    if (status) {
      query.status = status;
    }

    const prescriptions = await Prescription.find(query)
      .populate('doctorId', 'profile.firstName profile.lastName specialization')
      .populate('medications.medicineId', 'name genericName category')
      .sort({ issueDate: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Prescription.countDocuments(query);

    res.json({
      success: true,
      data: prescriptions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get patient prescriptions error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get doctor prescriptions
const getDoctorPrescriptions = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { status, page = 1, limit = 10 } = req.query;

    const query = { doctorId };

    if (status) {
      query.status = status;
    }

    const prescriptions = await Prescription.find(query)
      .populate('patientId', 'profile.firstName profile.lastName')
      .populate('medications.medicineId', 'name genericName category')
      .sort({ issueDate: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Prescription.countDocuments(query);

    res.json({
      success: true,
      data: prescriptions,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get doctor prescriptions error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Fill prescription
const fillPrescription = async (req, res) => {
  try {
    const { id } = req.params;
    const { pharmacyId, pharmacistId } = req.body;

    const prescription = await Prescription.findById(id);
    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: 'Prescription not found',
      });
    }

    if (prescription.status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Prescription is not active',
      });
    }

    // Check inventory availability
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
    }

    // Update inventory
    for (const med of prescription.medications) {
      await PharmacyInventory.findOneAndUpdate(
        { pharmacyId, medicineId: med.medicineId },
        { $inc: { stockLevel: -med.quantity } }
      );
    }

    prescription.status = 'filled';
    prescription.filledBy = {
      pharmacyId,
      filledAt: new Date(),
      pharmacistId,
    };

    await prescription.save();

    res.json({
      success: true,
      message: 'Prescription filled successfully',
      data: prescription,
    });
  } catch (error) {
    console.error('Fill prescription error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Cancel prescription
const cancelPrescription = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const prescription = await Prescription.findById(id);
    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: 'Prescription not found',
      });
    }

    // Only doctor who created it can cancel
    if (prescription.doctorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to cancel this prescription',
      });
    }

    prescription.status = 'cancelled';
    prescription.notes = reason;

    await prescription.save();

    res.json({
      success: true,
      message: 'Prescription cancelled successfully',
      data: prescription,
    });
  } catch (error) {
    console.error('Cancel prescription error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Search medicines
const searchMedicines = async (req, res) => {
  try {
    const { query, category, requiresPrescription } = req.query;

    const searchQuery = { isActive: true };

    if (query) {
      searchQuery.$text = { $search: query };
    }

    if (category) {
      searchQuery.category = category;
    }

    if (requiresPrescription !== undefined) {
      searchQuery.requiresPrescription = requiresPrescription === 'true';
    }

    const medicines = await Medicine.find(searchQuery)
      .select('name genericName category dosageForm strength manufacturer requiresPrescription')
      .limit(50);

    res.json({
      success: true,
      data: medicines,
    });
  } catch (error) {
    console.error('Search medicines error:', error);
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
    const { medicineId } = req.query;

    const query = { pharmacyId, status: 'active' };

    if (medicineId) {
      query.medicineId = medicineId;
    }

    const inventory = await PharmacyInventory.find(query)
      .populate('medicineId', 'name genericName category dosageForm strength')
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

// Get prescription PDF
const getPrescriptionPDF = async (req, res) => {
  try {
    const { id } = req.params;

    const prescription = await Prescription.findById(id)
      .populate('doctorId', 'profile.firstName profile.lastName licenseNumber')
      .populate('patientId', 'profile.firstName profile.lastName');

    if (!prescription) {
      return res.status(404).json({
        success: false,
        message: 'Prescription not found',
      });
    }

    // Check authorization
    const isAuthorized = (
      prescription.doctorId._id.toString() === req.user._id.toString() ||
      prescription.patientId._id.toString() === req.user._id.toString() ||
      req.user.role === 'pharmacy' ||
      req.user.role === 'admin'
    );

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this prescription',
      });
    }

    // Generate PDF on the fly
    const pdfBuffer = await generatePrescriptionPDF(prescription);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=prescription-${id}.pdf`);
    res.send(pdfBuffer);
  } catch (error) {
    console.error('Get prescription PDF error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Helper function to generate PDF
const generatePrescriptionPDF = async (prescription) => {
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument();
      const buffers = [];

      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => {
        const pdfBuffer = Buffer.concat(buffers);
        resolve(pdfBuffer);
      });

      // PDF content
      doc.fontSize(20).text('MEDLINK PRESCRIPTION', { align: 'center' });
      doc.moveDown();

      doc.fontSize(12).text(`Prescription ID: ${prescription._id}`);
      doc.text(`Issue Date: ${prescription.issueDate.toDateString()}`);
      doc.text(`Expiry Date: ${prescription.expiryDate.toDateString()}`);
      doc.moveDown();

      // Doctor info
      const doctor = await Doctor.findById(prescription.doctorId).select('profile.firstName profile.lastName licenseNumber');
      doc.text(`Doctor: Dr. ${doctor.profile.firstName} ${doctor.profile.lastName}`);
      doc.text(`License: ${doctor.licenseNumber}`);
      doc.moveDown();

      // Patient info
      const patient = await Patient.findById(prescription.patientId).select('profile.firstName profile.lastName');
      doc.text(`Patient: ${patient.profile.firstName} ${patient.profile.lastName}`);
      doc.moveDown();

      // Medications
      doc.fontSize(14).text('Medications:');
      prescription.medications.forEach((med, index) => {
        doc.fontSize(12).text(`${index + 1}. ${med.name} - ${med.dosage}`);
        doc.text(`   Quantity: ${med.quantity}, Frequency: ${med.frequency}`);
        if (med.instructions) {
          doc.text(`   Instructions: ${med.instructions}`);
        }
        doc.moveDown(0.5);
      });

      if (prescription.instructions) {
        doc.fontSize(14).text('General Instructions:');
        doc.fontSize(12).text(prescription.instructions);
      }

      // Digital signature
      if (prescription.digitalSignature) {
        doc.moveDown();
        doc.fontSize(10).text(`Digital Signature: ${prescription.digitalSignature.substring(0, 32)}...`, { align: 'center' });
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
};

module.exports = {
  createPrescription,
  getPrescription,
  getPatientPrescriptions,
  getDoctorPrescriptions,
  fillPrescription,
  cancelPrescription,
  searchMedicines,
  getPharmacyInventory,
  getPrescriptionPDF,
};
