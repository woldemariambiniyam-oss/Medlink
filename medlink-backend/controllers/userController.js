const { validationResult } = require('express-validator');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Pharmacy = require('../models/Pharmacy');
const { uploadToS3, deleteFromS3 } = require('../utils/fileUpload');

// Get user profile
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-password -refreshToken')
      .populate('profile');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update user profile
const updateProfile = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }

    const { firstName, lastName, phone, language } = req.body;
    const updateData = {};

    // Update basic profile info
    if (firstName || lastName || phone || language) {
      updateData['profile.firstName'] = firstName;
      updateData['profile.lastName'] = lastName;
      updateData['profile.phone'] = phone;
      updateData['profile.language'] = language;
    }

    // Role-specific updates
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    switch (user.role) {
      case 'patient':
        await updatePatientProfile(req, res);
        return;
      case 'doctor':
        await updateDoctorProfile(req, res);
        return;
      case 'pharmacy':
        await updatePharmacyProfile(req, res);
        return;
      default:
        // For admin and efda, only basic profile update
        break;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password -refreshToken');

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: updatedUser,
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update patient profile
const updatePatientProfile = async (req, res) => {
  try {
    const {
      dateOfBirth,
      gender,
      bloodType,
      height,
      weight,
      emergencyContacts,
      allergies,
      chronicConditions,
      currentMedications,
      medicalHistory,
      insurance,
      preferredLanguage,
      communicationPreferences,
    } = req.body;

    const updateData = {
      dateOfBirth,
      gender,
      bloodType,
      height,
      weight,
      emergencyContacts,
      allergies,
      chronicConditions,
      currentMedications,
      medicalHistory,
      insurance,
      preferredLanguage,
      communicationPreferences,
    };

    const updatedPatient = await Patient.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password -refreshToken');

    res.json({
      success: true,
      message: 'Patient profile updated successfully',
      data: updatedPatient,
    });
  } catch (error) {
    console.error('Update patient profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update doctor profile
const updateDoctorProfile = async (req, res) => {
  try {
    const {
      licenseNumber,
      specialization,
      qualifications,
      experience,
      practice,
      availability,
      consultationFee,
      services,
      languages,
      bio,
      awards,
      publications,
    } = req.body;

    const updateData = {
      licenseNumber,
      specialization,
      qualifications,
      experience,
      practice,
      availability,
      consultationFee,
      services,
      languages,
      bio,
      awards,
      publications,
    };

    const updatedDoctor = await Doctor.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password -refreshToken');

    res.json({
      success: true,
      message: 'Doctor profile updated successfully',
      data: updatedDoctor,
    });
  } catch (error) {
    console.error('Update doctor profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update pharmacy profile
const updatePharmacyProfile = async (req, res) => {
  try {
    const {
      businessName,
      licenseNumber,
      taxId,
      address,
      businessPhone,
      businessEmail,
      website,
      operatingHours,
      services,
      paymentMethods,
      delivery,
      manager,
      description,
      established,
      certifications,
      insuranceProviders,
    } = req.body;

    const updateData = {
      businessName,
      licenseNumber,
      taxId,
      address,
      businessPhone,
      businessEmail,
      website,
      operatingHours,
      services,
      paymentMethods,
      delivery,
      manager,
      description,
      established,
      certifications,
      insuranceProviders,
    };

    const updatedPharmacy = await Pharmacy.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('-password -refreshToken');

    res.json({
      success: true,
      message: 'Pharmacy profile updated successfully',
      data: updatedPharmacy,
    });
  } catch (error) {
    console.error('Update pharmacy profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get user settings
const getSettings = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('settings profile.language');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.json({
      success: true,
      data: {
        settings: user.settings,
        language: user.profile.language,
      },
    });
  } catch (error) {
    console.error('Get settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Update user settings
const updateSettings = async (req, res) => {
  try {
    const { notifications, privacy, language } = req.body;

    const updateData = {};

    if (notifications) {
      updateData['settings.notifications'] = notifications;
    }

    if (privacy) {
      updateData['settings.privacy'] = privacy;
    }

    if (language) {
      updateData['profile.language'] = language;
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      updateData,
      { new: true, runValidators: true }
    ).select('settings profile.language');

    res.json({
      success: true,
      message: 'Settings updated successfully',
      data: {
        settings: updatedUser.settings,
        language: updatedUser.profile.language,
      },
    });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Upload avatar
const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file uploaded',
      });
    }

    // Upload to S3
    const uploadResult = await uploadToS3(req.file, 'avatars');

    // Update user avatar
    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { 'profile.avatar': uploadResult.url },
      { new: true }
    ).select('profile.avatar');

    res.json({
      success: true,
      message: 'Avatar uploaded successfully',
      data: {
        avatar: updatedUser.profile.avatar,
      },
    });
  } catch (error) {
    console.error('Upload avatar error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Deactivate account
const deactivateAccount = async (req, res) => {
  try {
    const { reason, feedback } = req.body;

    // Mark user as inactive
    await User.findByIdAndUpdate(req.user._id, {
      isActive: false,
      deactivatedAt: new Date(),
      deactivationReason: reason,
      deactivationFeedback: feedback,
    });

    res.json({
      success: true,
      message: 'Account deactivated successfully',
    });
  } catch (error) {
    console.error('Deactivate account error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Export user data
const exportData = async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .select('-password -refreshToken')
      .populate('profile');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // In a real implementation, you would generate a comprehensive data export
    // including appointments, prescriptions, medical records, etc.
    const exportData = {
      user: user.toObject(),
      exportedAt: new Date(),
      exportFormat: 'JSON',
    };

    res.json({
      success: true,
      message: 'Data export prepared successfully',
      data: exportData,
    });
  } catch (error) {
    console.error('Export data error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

module.exports = {
  getProfile,
  updateProfile,
  updatePatientProfile,
  updateDoctorProfile,
  updatePharmacyProfile,
  getSettings,
  updateSettings,
  uploadAvatar,
  deactivateAccount,
  exportData,
};
