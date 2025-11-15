const Doctor = require('../models/Doctor');
const Review = require('../models/Review');
const Specialization = require('../models/Specialization');
const { validationResult } = require('express-validator');

// Search doctors with advanced filters
const searchDoctors = async (req, res) => {
  try {
    const {
      query,
      specialization,
      location,
      availability,
      rating,
      language,
      page = 1,
      limit = 10,
      sortBy = 'rating',
      sortOrder = 'desc',
    } = req.query;

    // Build search query
    const searchQuery = { isVerified: true, isActive: true };

    // Text search on name and bio
    if (query) {
      searchQuery.$text = { $search: query };
    }

    // Specialization filter
    if (specialization) {
      searchQuery.specialization = { $in: specialization.split(',') };
    }

    // Location filter (basic city match)
    if (location) {
      searchQuery['practice.address.city'] = new RegExp(location, 'i');
    }

    // Availability filter
    if (availability) {
      const today = new Date().toLocaleLowerCase().substring(0, 3);
      searchQuery[`availability.workingDays`] = today;
    }

    // Language filter
    if (language) {
      searchQuery.languages = {
        $elemMatch: { language: language }
      };
    }

    // Rating filter
    let minRating = 0;
    if (rating) {
      minRating = parseFloat(rating);
    }

    // Build aggregation pipeline
    const pipeline = [
      { $match: searchQuery },
      {
        $lookup: {
          from: 'reviews',
          localField: '_id',
          foreignField: 'doctorId',
          as: 'reviews',
        },
      },
      {
        $addFields: {
          averageRating: {
            $cond: {
              if: { $gt: [{ $size: '$reviews' }, 0] },
              then: { $avg: '$reviews.rating' },
              else: 0,
            },
          },
          reviewCount: { $size: '$reviews' },
        },
      },
      {
        $match: {
          averageRating: { $gte: minRating },
        },
      },
    ];

    // Sorting
    const sortOptions = {};
    if (sortBy === 'rating') {
      sortOptions.averageRating = sortOrder === 'desc' ? -1 : 1;
    } else if (sortBy === 'experience') {
      sortOptions.experience = sortOrder === 'desc' ? -1 : 1;
    } else if (sortBy === 'name') {
      sortOptions['profile.firstName'] = sortOrder === 'desc' ? -1 : 1;
    } else if (sortBy === 'distance') {
      // For distance sorting, would need coordinates - simplified for now
      sortOptions.createdAt = sortOrder === 'desc' ? -1 : 1;
    }

    pipeline.push({ $sort: sortOptions });

    // Pagination
    const skip = (page - 1) * limit;
    pipeline.push({ $skip: skip }, { $limit: parseInt(limit) });

    // Select fields
    pipeline.push({
      $project: {
        password: 0,
        verificationToken: 0,
        resetPasswordToken: 0,
        resetPasswordExpires: 0,
      },
    });

    const doctors = await Doctor.aggregate(pipeline);

    // Get total count for pagination
    const countPipeline = [
      { $match: searchQuery },
      {
        $lookup: {
          from: 'reviews',
          localField: '_id',
          foreignField: 'doctorId',
          as: 'reviews',
        },
      },
      {
        $addFields: {
          averageRating: {
            $cond: {
              if: { $gt: [{ $size: '$reviews' }, 0] },
              then: { $avg: '$reviews.rating' },
              else: 0,
            },
          },
        },
      },
      {
        $match: {
          averageRating: { $gte: minRating },
        },
      },
      { $count: 'total' },
    ];

    const countResult = await Doctor.aggregate(countPipeline);
    const total = countResult[0]?.total || 0;

    res.json({
      success: true,
      data: doctors,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error('Search doctors error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get nearby doctors using geospatial query
const getNearbyDoctors = async (req, res) => {
  try {
    const { lat, lng, radius = 10, specialization } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({
        success: false,
        message: 'Latitude and longitude are required',
      });
    }

    const coordinates = [parseFloat(lng), parseFloat(lat)];
    const radiusInMeters = parseFloat(radius) * 1000; // Convert km to meters

    const query = {
      isVerified: true,
      isActive: true,
      'practice.address.coordinates': {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates,
          },
          $maxDistance: radiusInMeters,
        },
      },
    };

    if (specialization) {
      query.specialization = { $in: specialization.split(',') };
    }

    const doctors = await Doctor.find(query)
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpires')
      .populate('reviews')
      .limit(50);

    // Add distance calculation and rating
    const doctorsWithDetails = doctors.map(doctor => {
      const doctorObj = doctor.toObject();

      // Calculate distance (simplified)
      const doctorCoords = doctor.practice?.address?.coordinates;
      if (doctorCoords) {
        const distance = calculateDistance(
          lat, lng,
          doctorCoords.latitude || doctorCoords[1],
          doctorCoords.longitude || doctorCoords[0]
        );
        doctorObj.distance = Math.round(distance * 10) / 10; // Round to 1 decimal
      }

      // Calculate average rating
      if (doctorObj.reviews && doctorObj.reviews.length > 0) {
        doctorObj.averageRating = doctorObj.reviews.reduce((sum, review) => sum + review.rating, 0) / doctorObj.reviews.length;
        doctorObj.reviewCount = doctorObj.reviews.length;
      } else {
        doctorObj.averageRating = 0;
        doctorObj.reviewCount = 0;
      }

      delete doctorObj.reviews; // Remove full reviews array
      return doctorObj;
    });

    // Sort by distance
    doctorsWithDetails.sort((a, b) => (a.distance || 999) - (b.distance || 999));

    res.json({
      success: true,
      data: doctorsWithDetails,
    });
  } catch (error) {
    console.error('Get nearby doctors error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get doctor profile with reviews
const getDoctorProfile = async (req, res) => {
  try {
    const { id } = req.params;

    const doctor = await Doctor.findById(id)
      .select('-password -verificationToken -resetPasswordToken -resetPasswordExpires')
      .populate({
        path: 'reviews',
        match: { status: 'active' },
        select: 'rating title comment categories createdAt patientId isVerified',
        populate: {
          path: 'patientId',
          select: 'profile.firstName profile.lastName',
        },
        options: { sort: { createdAt: -1 }, limit: 10 },
      });

    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found',
      });
    }

    // Calculate statistics
    const reviews = doctor.reviews || [];
    const stats = {
      totalReviews: reviews.length,
      averageRating: reviews.length > 0
        ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
        : 0,
      ratingDistribution: {
        5: reviews.filter(r => r.rating === 5).length,
        4: reviews.filter(r => r.rating === 4).length,
        3: reviews.filter(r => r.rating === 3).length,
        2: reviews.filter(r => r.rating === 2).length,
        1: reviews.filter(r => r.rating === 1).length,
      },
    };

    // Calculate category averages
    if (reviews.length > 0) {
      const categories = ['punctuality', 'bedsideManner', 'explanation', 'treatment', 'waitingTime'];
      stats.categoryAverages = {};

      categories.forEach(category => {
        const values = reviews
          .map(r => r.categories?.[category])
          .filter(val => val !== undefined);

        stats.categoryAverages[category] = values.length > 0
          ? values.reduce((sum, val) => sum + val, 0) / values.length
          : 0;
      });
    }

    const doctorObj = doctor.toObject();
    doctorObj.statistics = stats;

    res.json({
      success: true,
      data: doctorObj,
    });
  } catch (error) {
    console.error('Get doctor profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Create review for doctor
const createReview = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { appointmentId, rating, title, comment, categories, isAnonymous } = req.body;

    // Check if patient has completed appointment with this doctor
    if (appointmentId) {
      const appointment = await Appointment.findOne({
        _id: appointmentId,
        patientId: req.user._id,
        doctorId,
        status: 'completed',
      });

      if (!appointment) {
        return res.status(400).json({
          success: false,
          message: 'Invalid appointment or appointment not completed',
        });
      }
    }

    // Check if patient already reviewed this doctor
    const existingReview = await Review.findOne({
      patientId: req.user._id,
      doctorId,
      ...(appointmentId && { appointmentId }),
    });

    if (existingReview) {
      return res.status(400).json({
        success: false,
        message: 'You have already reviewed this doctor',
      });
    }

    const review = new Review({
      patientId: req.user._id,
      doctorId,
      appointmentId,
      rating,
      title,
      comment,
      categories,
      isAnonymous: isAnonymous || false,
      isVerified: !!appointmentId,
      createdBy: req.user._id,
    });

    await review.save();

    res.status(201).json({
      success: true,
      message: 'Review created successfully',
      data: review,
    });
  } catch (error) {
    console.error('Create review error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get specializations
const getSpecializations = async (req, res) => {
  try {
    const specializations = await Specialization.find({ isActive: true })
      .sort({ name: 1 });

    res.json({
      success: true,
      data: specializations,
    });
  } catch (error) {
    console.error('Get specializations error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Helper function to calculate distance between two points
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
  searchDoctors,
  getNearbyDoctors,
  getDoctorProfile,
  createReview,
  getSpecializations,
};
