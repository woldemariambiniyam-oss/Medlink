const mongoose = require('mongoose');

const emergencyAlertSchema = new mongoose.Schema({
  patientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Patient',
    required: true,
  },
  alertType: {
    type: String,
    enum: [
      'medical_emergency',
      'accident',
      'heart_attack',
      'stroke',
      'breathing_difficulty',
      'severe_pain',
      'unconscious',
      'poisoning',
      'allergic_reaction',
      'other',
    ],
    required: true,
  },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    required: true,
  },
  description: {
    type: String,
    required: true,
    maxlength: 500,
  },
  location: {
    coordinates: {
      latitude: {
        type: Number,
        required: true,
        min: -90,
        max: 90,
      },
      longitude: {
        type: Number,
        required: true,
        min: -180,
        max: 180,
      },
    },
    address: {
      street: String,
      city: String,
      state: String,
      zipCode: String,
    },
  },
  emergencyContacts: [{
    contactId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'EmergencyContact',
    },
    name: String,
    phone: String,
    relationship: String,
    notified: {
      type: Boolean,
      default: false,
    },
    notifiedAt: Date,
  }],
  medicalInfo: {
    bloodType: String,
    allergies: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Allergy',
    }],
    currentMedications: [{
      medicineId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Medicine',
      },
      name: String,
      dosage: String,
      frequency: String,
    }],
    medicalConditions: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MedicalHistory',
    }],
    lastKnownVitals: {
      bloodPressure: String,
      heartRate: Number,
      temperature: Number,
      oxygenSaturation: Number,
    },
  },
  response: {
    status: {
      type: String,
      enum: ['pending', 'dispatched', 'en_route', 'on_scene', 'transporting', 'delivered', 'cancelled'],
      default: 'pending',
    },
    assignedAmbulance: {
      ambulanceId: String,
      vehicleNumber: String,
      eta: Date,
    },
    assignedHospital: {
      hospitalId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Hospital',
      },
      name: String,
      address: String,
      distance: Number,
    },
    respondingUnits: [{
      unitId: String,
      unitType: String, // ambulance, fire, police
      eta: Date,
      status: String,
    }],
    responderNotes: [{
      note: String,
      timestamp: {
        type: Date,
        default: Date.now,
      },
      responderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    }],
  },
  vitalSigns: [{
    timestamp: {
      type: Date,
      default: Date.now,
    },
    bloodPressure: String,
    heartRate: Number,
    temperature: Number,
    oxygenSaturation: Number,
    respiratoryRate: Number,
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  }],
  timeline: [{
    event: {
      type: String,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    details: String,
    location: {
      latitude: Number,
      longitude: Number,
    },
  }],
  resolution: {
    outcome: {
      type: String,
      enum: ['resolved', 'transported', 'refused_care', 'false_alarm', 'other'],
    },
    destination: {
      hospitalId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Hospital',
      },
      name: String,
      address: String,
    },
    dischargeNotes: String,
    resolvedAt: Date,
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  isActive: {
    type: Boolean,
    default: true,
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
emergencyAlertSchema.index({ patientId: 1, createdAt: -1 });
emergencyAlertSchema.index({ 'location.coordinates': '2dsphere' });
emergencyAlertSchema.index({ severity: 1, status: 1 });
emergencyAlertSchema.index({ 'response.status': 1 });
emergencyAlertSchema.index({ isActive: 1 });

// Pre-save middleware to add initial timeline event
emergencyAlertSchema.pre('save', function(next) {
  if (this.isNew) {
    this.timeline.push({
      event: 'Emergency alert created',
      details: `Alert type: ${this.alertType}, Severity: ${this.severity}`,
      location: this.location.coordinates,
    });
  }
  next();
});

module.exports = mongoose.model('EmergencyAlert', emergencyAlertSchema);
