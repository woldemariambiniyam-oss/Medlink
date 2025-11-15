const Appointment = require('../models/Appointment');
const Doctor = require('../models/Doctor');
const Patient = require('../models/Patient');
const { sendAppointmentReminder } = require('../utils/emailService');
const { authorizeRoles } = require('../middleware/authMiddleware');
const { getIo } = require('../socket');

// Get doctor availability
const getAvailability = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { date } = req.query; // Optional date filter

    const doctor = await Doctor.findById(doctorId).select('availability');
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found',
      });
    }

    const availability = doctor.availability;
    const startDate = date ? new Date(date) : new Date();
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    // Get existing appointments for the doctor on the date
    const existingAppointments = await Appointment.find({
      doctorId,
      date: { $gte: startDate, $lt: endDate },
      status: { $in: ['pending', 'confirmed'] },
    }).select('time duration');

    // Calculate available slots based on working hours and appointments
    const availableSlots = calculateAvailableSlots(availability, existingAppointments, startDate);

    res.json({
      success: true,
      data: {
        doctorId,
        date: startDate.toISOString().split('T')[0],
        availableSlots,
      },
    });
  } catch (error) {
    console.error('Get availability error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Book appointment
const bookAppointment = async (req, res) => {
  try {
    const { patientId, doctorId, date, time, duration, type, notes } = req.body;

    // Check if slot is available
    const doctor = await Doctor.findById(doctorId).select('availability');
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found',
      });
    }

    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    const existingAppointments = await Appointment.find({
      doctorId,
      date: { $gte: startDate, $lt: endDate },
      status: { $in: ['pending', 'confirmed'] },
    }).select('time duration');

    const availableSlots = calculateAvailableSlots(doctor.availability, existingAppointments, startDate);
    const isAvailable = availableSlots.some(slot => slot.time === time && (slot.duration >= (duration || 30)));
    
    if (!isAvailable) {
      return res.status(400).json({
        success: false,
        message: 'Slot not available',
      });
    }

    const appointment = new Appointment({
      patientId,
      doctorId,
      date: new Date(date),
      time,
      duration: duration || 30,
      type: type || 'virtual',
      notes,
      status: 'pending',
      createdBy: req.user._id,
    });

    await appointment.save();

    // Emit real-time update via Socket.io
    try {
      const io = getIo();
      io.to(doctorId.toString()).emit('appointmentBooked', {
        appointmentId: appointment._id,
        doctorId,
        patientId,
        date,
        time,
        type,
      });
      io.to(patientId.toString()).emit('appointmentBooked', {
        appointmentId: appointment._id,
        doctorId,
        patientId,
        date,
        time,
        type,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
      // Continue even if socket fails
    }

    // Send reminder email
    const doctorInfo = await Doctor.findById(doctorId).select('profile.firstName profile.lastName');
    const appointmentDetails = {
      doctorName: `${doctorInfo.profile.firstName} ${doctorInfo.profile.lastName}`,
      date: date,
      time,
      type,
    };
    const patient = await Patient.findById(patientId).select('profile.email');
    await sendAppointmentReminder(patient.profile.email, appointmentDetails);

    res.status(201).json({
      success: true,
      message: 'Appointment booked successfully',
      data: appointment,
    });
  } catch (error) {
    console.error('Book appointment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Reschedule appointment
const rescheduleAppointment = async (req, res) => {
  try {
    const { id } = req.params;
    const { date, time, duration, notes } = req.body;

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found',
      });
    }

    // Check authorization - patient or doctor
    if (appointment.patientId.toString() !== req.user._id.toString() && 
        appointment.doctorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    // Check new slot availability
    const doctor = await Doctor.findById(appointment.doctorId).select('availability');
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: 'Doctor not found',
      });
    }

    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(startDate);
    endDate.setDate(endDate.getDate() + 1);

    const existingAppointments = await Appointment.find({
      doctorId: appointment.doctorId,
      date: { $gte: startDate, $lt: endDate },
      status: { $in: ['pending', 'confirmed'] },
      _id: { $ne: id }, // Exclude current appointment
    }).select('time duration');

    const availableSlots = calculateAvailableSlots(doctor.availability, existingAppointments, startDate);
    const isAvailable = availableSlots.some(slot => slot.time === time && (slot.duration >= (duration || appointment.duration)));
    
    if (!isAvailable) {
      return res.status(400).json({
        success: false,
        message: 'New slot not available',
      });
    }

    appointment.date = new Date(date);
    appointment.time = time;
    appointment.duration = duration || appointment.duration;
    appointment.notes = notes || appointment.notes;
    appointment.status = 'rescheduled';
    appointment.updatedBy = req.user._id;

    await appointment.save();

    // Emit real-time update
    try {
      const io = getIo();
      io.to(appointment.doctorId.toString()).emit('appointmentRescheduled', {
        appointmentId: id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        date,
        time,
      });
      io.to(appointment.patientId.toString()).emit('appointmentRescheduled', {
        appointmentId: id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        date,
        time,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

    res.json({
      success: true,
      message: 'Appointment rescheduled successfully',
      data: appointment,
    });
  } catch (error) {
    console.error('Reschedule appointment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Cancel appointment
const cancelAppointment = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const appointment = await Appointment.findById(id);
    if (!appointment) {
      return res.status(404).json({
        success: false,
        message: 'Appointment not found',
      });
    }

    // Check authorization
    if (appointment.patientId.toString() !== req.user._id.toString() && 
        appointment.doctorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized',
      });
    }

    appointment.status = 'cancelled';
    appointment.notes = appointment.notes ? `${appointment.notes} | Cancellation reason: ${reason}` : `Cancellation reason: ${reason}`;
    appointment.updatedBy = req.user._id;

    await appointment.save();

    // Emit real-time update
    try {
      const io = getIo();
      io.to(appointment.doctorId.toString()).emit('appointmentCancelled', {
        appointmentId: id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        reason,
      });
      io.to(appointment.patientId.toString()).emit('appointmentCancelled', {
        appointmentId: id,
        doctorId: appointment.doctorId,
        patientId: appointment.patientId,
        reason,
      });
    } catch (socketError) {
      console.error('Socket.io error:', socketError);
    }

    res.json({
      success: true,
      message: 'Appointment cancelled successfully',
      data: appointment,
    });
  } catch (error) {
    console.error('Cancel appointment error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get patient appointments
const getPatientAppointments = async (req, res) => {
  try {
    const { patientId } = req.params;
    const { status, dateFrom, dateTo } = req.query;

    const query = { patientId };

    if (status) {
      query.status = status;
    }

    if (dateFrom || dateTo) {
      query.date = {};
      if (dateFrom) query.date.$gte = new Date(dateFrom);
      if (dateTo) query.date.$lte = new Date(dateTo);
    }

    const appointments = await Appointment.find(query)
      .populate('doctorId', 'profile.firstName profile.lastName specialization')
      .populate('patientId', 'profile.firstName profile.lastName')
      .sort({ date: -1, time: 1 })
      .limit(50);

    res.json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    console.error('Get patient appointments error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Get doctor appointments
const getDoctorAppointments = async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { status, dateFrom, dateTo } = req.query;

    const query = { doctorId };

    if (status) {
      query.status = status;
    }

    if (dateFrom || dateTo) {
      query.date = {};
      if (dateFrom) query.date.$gte = new Date(dateFrom);
      if (dateTo) query.date.$lte = new Date(dateTo);
    }

    const appointments = await Appointment.find(query)
      .populate('doctorId', 'profile.firstName profile.lastName')
      .populate('patientId', 'profile.firstName profile.lastName')
      .sort({ date: -1, time: 1 })
      .limit(50);

    res.json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    console.error('Get doctor appointments error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error',
    });
  }
};

// Helper function to calculate available slots
const calculateAvailableSlots = (availability, existingAppointments, date) => {
  const day = date.getDay();
  const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const dayName = dayNames[day];

  if (!availability.workingDays.includes(dayName)) {
    return [];
  }

  const startTime = availability.workingHours.start;
  const endTime = availability.workingHours.end;
  const slotDuration = 30; // minutes

  // Parse times to minutes
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);

  // Get break times for the day
  const breaks = availability.breakTimes.filter(breakTime => breakTime.days.includes(dayName));
  const breakMinutes = breaks.map(breakTime => ({
    start: parseTimeToMinutes(breakTime.start),
    end: parseTimeToMinutes(breakTime.end),
  }));

  // Get existing appointment times
  const occupiedMinutes = existingAppointments.flatMap(apt => {
    const start = parseTimeToMinutes(apt.time);
    return Array.from({ length: Math.ceil(apt.duration / slotDuration) }, (_, i) => start + i * slotDuration);
  });

  const availableSlots = [];
  for (let minute = startMinutes; minute < endMinutes; minute += slotDuration) {
    const timeStr = minutesToTime(minute);
    const isOccupied = occupiedMinutes.includes(minute);
    const isBreak = breakMinutes.some(breakTime => minute >= breakTime.start && minute < breakTime.end);

    if (!isOccupied && !isBreak) {
      availableSlots.push({
        time: timeStr,
        duration: slotDuration,
      });
    }
  }

  return availableSlots;
};

// Helper functions for time calculation
const parseTimeToMinutes = (timeStr) => {
  const [hours, minutes] = timeStr.split(':').map(Number);
  return hours * 60 + minutes;
};

const minutesToTime = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
};

module.exports = {
  getAvailability,
  bookAppointment,
  rescheduleAppointment,
  cancelAppointment,
  getPatientAppointments,
  getDoctorAppointments,
};
