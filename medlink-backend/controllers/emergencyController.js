const EmergencyAlert = require('../models/EmergencyAlert');
const EmergencyContact = require('../models/EmergencyContact');
const Hospital = require('../models/Hospital');
const Patient = require('../models/Patient');
const Allergy = require('../models/Allergy');
const MedicalHistory = require('../models/MedicalHistory');
const { sendEmergencyAlert, sendEmergencyUpdate } = require('../utils/emailService');
const { validationResult } = require('express-validator');

// Create emergency alert
const createEmergencyAlert = async (req, res) => {
  try {
    const {
      alertType,
      severity,
      description,
      latitude,
      longitude,
      address,
    } = req.body;

    // Get patient profile and medical info
    const patient = await Patient.findOne({ userId: req.user._id })
      .populate('allergies')
      .populate('medicalHistory');

    if (!patient) {
      return res.status(404).json({
        success: false,
        message: 'Patient profile not found',
      });
    }

    // Get emergency contacts
    const emergencyContacts = await EmergencyContact.find({
      patientId: patient._id,
      isActive: true,
    });

    // Find nearest hospitals with emergency services
    const nearestHospitals = await Hospital.find({
      'emergencyServices.available': true,
      isActive: true,
      'address.coordinates': {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [longitude, latitude],
          },
          $maxDistance: 50000, // 50km radius
        },
      },
    }).limit(3);

    // Create emergency alert
    const alert = new EmergencyAlert({
      patientId: patient._id,
      alertType,
      severity,
      description,
      location: {
        coordinates: { latitude, longitude },
        address,
      },
      emergencyContacts: emergencyContacts.map(contact => ({
        contactId: contact._id,
        name: contact.name,
        phone: contact.phoneNumbers.find(p => p.isPrimary)?.number || contact.phoneNumbers[0]?.number,
        relationship: contact.relationship,
      })),
      medicalInfo: {
        bloodType: patient.bloodType,
        allergies: patient.allergies,
        currentMedications: patient.currentMedications || [],
        medicalConditions: patient.medicalHistory,
      },
      createdBy: req.user._id,
    });

    await alert.save();

    // Assign nearest hospital
    if (nearestHospitals.length > 0) {
      const nearestHospital = nearestHospitals[0];
      alert.response.assignedHospital = {
        hospitalId: nearestHospital._id,
        name: nearestHospital.name,
        address: `${nearestHospital.address.street}, ${nearestHospital.address.city}`,
        distance: calculateDistance(
          latitude, longitude,
          nearestHospital.address.coordinates.latitude,
          nearestHospital.address.coordinates.longitude
        ),
      };
      await alert.save();
    }

    // Send notifications to emergency contacts
    for (const contact of emergencyContacts) {
      if (contact.notificationPreferences.sms || contact.notificationPreferences.email) {
        try {
          await sendEmergencyAlert(contact, alert);
          await EmergencyContact.findByIdAndUpdate(contact._id, {
            $push: {
              notificationHistory: {
                alertId: alert._id,
                notifiedAt: new Date(),
                method: contact.notificationPreferences.sms ? 'sms' : 'email',
                status: 'sent',
              },
            },
            lastNotified: new Date(),
          });
        } catch (error) {
          console.error('Failed to notify emergency contact:', error);
        }
      }
    }

    // Notify emergency services (simulated)
    // In production, this would integrate with emergency dispatch systems
    console.log(`🚨 EMERGENCY ALERT: ${alertType} - ${severity} severity at ${address}`);

    res.status(201).json({
      success: true,
      message: 'Emergency alert created successfully. Help is on the way.',
      data: alert,
    });
  } catch (error) {
    console.error('Create emergency alert error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get emergency alert by ID
const getEmergencyAlert = async (req, res) => {
  try {
    const { id } = req.params;

    const alert = await EmergencyAlert.findById(id)
      .populate('patientId', 'profile.firstName profile.lastName bloodType')
      .populate('emergencyContacts.contactId', 'name relationship phoneNumbers')
      .populate('response.assignedHospital.hospitalId', 'name address contact')
      .populate('response.responderNotes.responderId', 'profile.firstName profile.lastName')
      .populate('vitalSigns.recordedBy', 'profile.firstName profile.lastName')
      .populate('resolution.resolvedBy', 'profile.firstName profile.lastName');

    if (!alert) {
      return res.status(404).json({
        success: false,
        message: 'Emergency alert not found',
      });
    }

    // Check authorization - patient, emergency contacts, or emergency services
    const isAuthorized = (
      alert.patientId.userId?.toString() === req.user._id.toString() ||
      alert.emergencyContacts.some(contact => contact.contactId?.userId?.toString() === req.user._id.toString()) ||
      req.user.role === 'emergency' ||
      req.user.role === 'admin'
    );

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to view this emergency alert',
      });
    }

    res.json({
      success: true,
      data: alert,
    });
  } catch (error) {
    console.error('Get emergency alert error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get patient emergency alerts
const getPatientAlerts = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;

    const query = { patientId: req.user._id };

    if (status) {
      query['response.status'] = status;
    }

    const alerts = await EmergencyAlert.find(query)
      .populate('response.assignedHospital.hospitalId', 'name address')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await EmergencyAlert.countDocuments(query);

    res.json({
      success: true,
      data: alerts,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Get patient alerts error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update emergency alert status (emergency services)
const updateAlertStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, responderNotes, vitalSigns, assignedAmbulance, eta } = req.body;

    const alert = await EmergencyAlert.findById(id);
    if (!alert) {
      return res.status(404).json({
        success: false,
        message: 'Emergency alert not found',
      });
    }

    // Update status
    alert.response.status = status;

    // Add timeline event
    alert.timeline.push({
      event: `Status updated to ${status}`,
      details: responderNotes || `Alert status changed by emergency services`,
      location: alert.location.coordinates,
    });

    // Add responder notes
    if (responderNotes) {
      alert.response.responderNotes.push({
        note: responderNotes,
        responderId: req.user._id,
      });
    }

    // Add vital signs
    if (vitalSigns) {
      alert.vitalSigns.push({
        ...vitalSigns,
        recordedBy: req.user._id,
      });
    }

    // Update assigned ambulance
    if (assignedAmbulance) {
      alert.response.assignedAmbulance = {
        ...assignedAmbulance,
        eta: eta ? new Date(eta) : undefined,
      };
    }

    await alert.save();

    // Send update notifications
    if (alert.emergencyContacts.length > 0) {
      const patient = await Patient.findById(alert.patientId);
      for (const contact of alert.emergencyContacts) {
        try {
          await sendEmergencyUpdate(contact, alert, status);
        } catch (error) {
          console.error('Failed to send emergency update:', error);
        }
      }
    }

    res.json({
      success: true,
      message: 'Emergency alert updated successfully',
      data: alert,
    });
  } catch (error) {
    console.error('Update alert status error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Resolve emergency alert
const resolveAlert = async (req, res) => {
  try {
    const { id } = req.params;
    const { outcome, destination, dischargeNotes } = req.body;

    const alert = await EmergencyAlert.findById(id);
    if (!alert) {
      return res.status(404).json({
        success: false,
        message: 'Emergency alert not found',
      });
    }

    alert.resolution = {
      outcome,
      destination,
      dischargeNotes,
      resolvedAt: new Date(),
      resolvedBy: req.user._id,
    };

    alert.response.status = 'delivered';
    alert.isActive = false;

    // Add timeline event
    alert.timeline.push({
      event: 'Emergency resolved',
      details: `Outcome: ${outcome}`,
      location: alert.location.coordinates,
    });

    await alert.save();

    res.json({
      success: true,
      message: 'Emergency alert resolved successfully',
      data: alert,
    });
  } catch (error) {
    console.error('Resolve alert error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get nearby hospitals
const getNearbyHospitals = async (req, res) => {
  try {
    const { lat, lng, radius = 50, services } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        message: 'Latitude and longitude are required',
      });
    }

    const query = {
      isActive: true,
      'address.coordinates': {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(lng), parseFloat(lat)],
          },
          $maxDistance: parseFloat(radius) * 1000, // Convert km to meters
        },
      },
    };

    if (services) {
      query.services = { $in: services.split(',') };
    }

    const hospitals = await Hospital.find(query)
      .select('name nameAm type address contact services facilities emergencyServices ratings')
      .limit(20);

    // Add distance calculation
    const hospitalsWithDistance = hospitals.map(hospital => {
      const hospitalObj = hospital.toObject();
      hospitalObj.distance = calculateDistance(
        lat, lng,
        hospital.address.coordinates.latitude,
        hospital.address.coordinates.longitude
      );
      return hospitalObj;
    });

    res.json({
      success: true,
      data: hospitalsWithDistance,
    });
  } catch (error) {
    console.error('Get nearby hospitals error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Emergency contacts management
const createEmergencyContact = async (req, res) => {
  try {
    const contactData = { ...req.body, patientId: req.user._id, createdBy: req.user._id };

    const contact = new EmergencyContact(contactData);
    await contact.save();

    res.status(201).json({
      success: true,
      message: 'Emergency contact created successfully',
      data: contact,
    });
  } catch (error) {
    console.error('Create emergency contact error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

const getEmergencyContacts = async (req, res) => {
  try {
    const contacts = await EmergencyContact.find({
      patientId: req.user._id,
      isActive: true,
    }).sort({ isPrimary: -1, createdAt: -1 });

    res.json({
      success: true,
      data: contacts,
    });
  } catch (error) {
    console.error('Get emergency contacts error:', error);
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
  createEmergencyAlert,
  getEmergencyAlert,
  getPatientAlerts,
  updateAlertStatus,
  resolveAlert,
  getNearbyHospitals,
  createEmergencyContact,
  getEmergencyContacts,
};
