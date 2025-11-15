require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Pharmacy = require('../models/Pharmacy');
const Medicine = require('../models/Medicine');
const connectDB = require('../config/database');

const seedData = {
  medicines: [
    {
      name: 'Paracetamol',
      genericName: 'Acetaminophen',
      category: 'analgesics',
      dosageForm: 'tablet',
      strength: '500mg',
      manufacturer: 'Generic Pharma',
      description: 'Pain reliever and fever reducer',
      indications: ['pain', 'fever'],
      requiresPrescription: false,
    },
    {
      name: 'Amoxicillin',
      genericName: 'Amoxicillin',
      category: 'antibiotics',
      dosageForm: 'capsule',
      strength: '500mg',
      manufacturer: 'Antibiotic Labs',
      description: 'Antibiotic for bacterial infections',
      indications: ['bacterial infections'],
      requiresPrescription: true,
    },
    {
      name: 'Ibuprofen',
      genericName: 'Ibuprofen',
      category: 'analgesics',
      dosageForm: 'tablet',
      strength: '200mg',
      manufacturer: 'Pain Relief Inc',
      description: 'NSAID for pain and inflammation',
      indications: ['pain', 'inflammation', 'fever'],
      requiresPrescription: false,
    },
  ],

  users: [
    {
      email: 'patient@example.com',
      password: 'password123',
      role: 'patient',
      isVerified: true,
      isActive: true,
      dateOfBirth: new Date('1990-01-01'),
      gender: 'male',
      profile: {
        firstName: 'John',
        lastName: 'Doe',
        phone: '+251911111111',
        language: 'en',
      },
    },
  ],

  doctors: [
    {
      email: 'sarah.johnson@medlink.et',
      password: 'password123',
      role: 'doctor',
      isVerified: true,
      profile: {
        firstName: 'Dr. Sarah',
        lastName: 'Johnson',
        phone: '+251911123456',
        language: 'en',
      },
      licenseNumber: 'DOC-001',
      specialization: ['general_medicine', 'internal_medicine'],
      qualifications: [{
        degree: 'MD',
        institution: 'Addis Ababa University',
        year: 2015,
      }],
      experience: 8,
      practice: {
        name: 'Johnson Medical Practice',
        address: {
          street: '123 Bole Road',
          city: 'Addis Ababa',
          country: 'Ethiopia',
        },
      },
      availability: {
        workingDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'],
        workingHours: {
          start: '09:00',
          end: '17:00',
        },
      },
      consultationFee: {
        inPerson: 500,
        virtual: 300,
        currency: 'ETB',
      },
      languages: [{
        language: 'en',
        proficiency: 'native',
      }, {
        language: 'am',
        proficiency: 'fluent',
      }],
      bio: 'Experienced general practitioner with 8 years of practice.',
    },
  ],

  pharmacies: [
    {
      email: 'info@medlinkpharmacy.et',
      password: 'password123',
      role: 'pharmacy',
      isVerified: true,
      profile: {
        firstName: 'Medlink',
        lastName: 'Pharmacy',
        phone: '+251911654321',
        language: 'en',
      },
      businessName: 'Medlink Pharmacy',
      licenseNumber: 'PHARM-001',
      businessPhone: '+251911654321',
      address: {
        street: '456 Kazanchis Street',
        city: 'Addis Ababa',
        country: 'Ethiopia',
        coordinates: {
          latitude: 9.0192,
          longitude: 38.7525,
        },
      },
      operatingHours: {
        monday: { open: '08:00', close: '20:00', isOpen: true },
        tuesday: { open: '08:00', close: '20:00', isOpen: true },
        wednesday: { open: '08:00', close: '20:00', isOpen: true },
        thursday: { open: '08:00', close: '20:00', isOpen: true },
        friday: { open: '08:00', close: '20:00', isOpen: true },
        saturday: { open: '09:00', close: '18:00', isOpen: true },
        sunday: { open: '10:00', close: '16:00', isOpen: true },
      },
      services: ['prescription_filling', 'over_the_counter_medicine', 'delivery'],
      paymentMethods: ['cash', 'card', 'mobile_money'],
      delivery: {
        isAvailable: true,
        radius: 10,
        fee: 50,
        minimumOrder: 100,
      },
    },
  ],
};

const seedDatabase = async () => {
  try {
    await connectDB();

    console.log('Seeding database...');

    // Clear existing data
    await Medicine.deleteMany({});
    await User.deleteMany({});

    // Seed medicines
    const medicines = await Medicine.insertMany(seedData.medicines);
    console.log(`Seeded ${medicines.length} medicines`);

    // Seed users
    for (const userData of seedData.users) {
      const user = new Patient(userData);
      await user.save();
    }
    console.log(`Seeded ${seedData.users.length} users`);

    // Seed doctors
    for (const doctorData of seedData.doctors) {
      const doctor = new Doctor(doctorData);
      await doctor.save();
    }
    console.log(`Seeded ${seedData.doctors.length} doctors`);

    // Seed pharmacies
    for (const pharmacyData of seedData.pharmacies) {
      const pharmacy = new Pharmacy(pharmacyData);
      await pharmacy.save();
    }
    console.log(`Seeded ${seedData.pharmacies.length} pharmacies`);

    console.log('Database seeded successfully!');
    process.exit(0);
  } catch (error) {
    console.error('Seeding error:', error);
    process.exit(1);
  }
};

seedDatabase();
