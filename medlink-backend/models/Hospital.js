const mongoose = require('mongoose');

const hospitalSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
  },
  nameAm: {
    type: String,
    required: true,
  },
  type: {
    type: String,
    enum: [
      'general',
      'specialized',
      'teaching',
      'district',
      'private',
      'military',
      'other',
    ],
    required: true,
  },
  address: {
    street: String,
    city: String,
    state: String,
    zipCode: String,
    coordinates: {
      latitude: {
        type: Number,
        min: -90,
        max: 90,
      },
      longitude: {
        type: Number,
        min: -180,
        max: 180,
      },
    },
  },
  contact: {
    phone: {
      type: String,
      required: true,
    },
    emergencyPhone: String,
    email: String,
    website: String,
  },
  services: [{
    type: String,
    enum: [
      'emergency',
      'surgery',
      'cardiology',
      'neurology',
      'orthopedics',
      'pediatrics',
      'obstetrics_gynecology',
      'oncology',
      'radiology',
      'laboratory',
      'pharmacy',
      'ambulance',
      'icu',
      'other',
    ],
  }],
  facilities: {
    beds: {
      total: Number,
      available: Number,
      icu: Number,
      emergency: Number,
    },
    operatingRooms: Number,
    ambulances: Number,
    specialties: [String],
  },
  emergencyServices: {
    available: {
      type: Boolean,
      default: true,
    },
    level: {
      type: String,
      enum: ['level_1', 'level_2', 'level_3', 'level_4', 'level_5'],
    },
    responseTime: Number, // in minutes
    specialties: [String],
  },
  operatingHours: {
    monday: { open: String, close: String, isOpen: Boolean },
    tuesday: { open: String, close: String, isOpen: Boolean },
    wednesday: { open: String, close: String, isOpen: Boolean },
    thursday: { open: String, close: String, isOpen: Boolean },
    friday: { open: String, close: String, isOpen: Boolean },
    saturday: { open: String, close: String, isOpen: Boolean },
    sunday: { open: String, close: String, isOpen: Boolean },
    emergency: { is24Hours: Boolean },
  },
  insurance: [{
    provider: String,
    accepted: Boolean,
  }],
  ratings: {
    average: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    count: {
      type: Number,
      default: 0,
    },
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  verified: {
    type: Boolean,
    default: false,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// Indexes
hospitalSchema.index({ name: 1 });
hospitalSchema.index({ 'address.city': 1 });
hospitalSchema.index({ 'address.coordinates': '2dsphere' });
hospitalSchema.index({ type: 1 });
hospitalSchema.index({ services: 1 });
hospitalSchema.index({ 'emergencyServices.available': 1 });
hospitalSchema.index({ isActive: 1 });

module.exports = mongoose.model('Hospital', hospitalSchema);
