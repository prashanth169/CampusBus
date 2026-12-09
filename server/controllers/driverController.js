const Driver = require('../models/Driver');
const User = require('../models/User');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const Student = require('../models/Student');

/**
 * Get all drivers
 * GET /api/drivers
 */
exports.getAllDrivers = async (req, res) => {
  try {
    const { status, search } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    let drivers = await Driver.find(query)
      .populate('user', 'fullName email mobileNumber isActive avatar')
      .populate('assignedBus', 'busNumber registrationNumber status')
      .populate('currentTrip')
      .sort({ createdAt: -1 });

    if (search) {
      const s = search.toLowerCase();
      drivers = drivers.filter(
        (d) =>
          d.licenseNumber.toLowerCase().includes(s) ||
          d.user?.fullName.toLowerCase().includes(s) ||
          d.user?.email.toLowerCase().includes(s) ||
          d.user?.mobileNumber?.includes(s)
      );
    }

    return res.status(200).json({
      success: true,
      count: drivers.length,
      drivers,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get driver by ID
 * GET /api/drivers/:id
 */
exports.getDriverById = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id)
      .populate('user', 'fullName email mobileNumber isActive avatar')
      .populate({
        path: 'assignedBus',
        populate: { path: 'assignedRoute', populate: { path: 'stops.stop' } },
      })
      .populate('currentTrip');

    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    return res.status(200).json({
      success: true,
      driver,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create driver
 * POST /api/drivers
 */
exports.createDriver = async (req, res) => {
  try {
    const { fullName, email, password, mobileNumber, licenseNumber, experienceYears, assignedBus, emergencyContact } = req.body;

    if (!fullName || !email || !licenseNumber) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and license number are required.',
      });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'A user with this email already exists.',
      });
    }

    const existingDriver = await Driver.findOne({ licenseNumber: licenseNumber.toUpperCase().trim() });
    if (existingDriver) {
      return res.status(400).json({
        success: false,
        message: 'A driver with this license number already exists.',
      });
    }

    const user = new User({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      password: password || 'Driver@123',
      mobileNumber: mobileNumber || '',
      role: 'driver',
    });
    await user.save();

    const driver = new Driver({
      user: user._id,
      licenseNumber: licenseNumber.toUpperCase().trim(),
      experienceYears: experienceYears || 1,
      assignedBus: assignedBus || null,
      emergencyContact: emergencyContact || '',
    });
    await driver.save();

    if (assignedBus) {
      await Bus.findByIdAndUpdate(assignedBus, { assignedDriver: driver._id });
    }

    const populated = await Driver.findById(driver._id)
      .populate('user', 'fullName email mobileNumber')
      .populate('assignedBus', 'busNumber');

    return res.status(201).json({
      success: true,
      message: 'Driver account created successfully.',
      driver: populated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update driver
 * PUT /api/drivers/:id
 */
exports.updateDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    const { fullName, email, mobileNumber, licenseNumber, experienceYears, assignedBus, emergencyContact, status, isActive } = req.body;

    // Update User
    if (fullName || email || mobileNumber !== undefined || isActive !== undefined) {
      const user = await User.findById(driver.user);
      if (user) {
        if (fullName) user.fullName = fullName.trim();
        if (email) user.email = email.toLowerCase().trim();
        if (mobileNumber !== undefined) user.mobileNumber = mobileNumber;
        if (isActive !== undefined) user.isActive = isActive;
        await user.save();
      }
    }

    if (licenseNumber) driver.licenseNumber = licenseNumber.toUpperCase().trim();
    if (experienceYears !== undefined) driver.experienceYears = experienceYears;
    if (emergencyContact !== undefined) driver.emergencyContact = emergencyContact;
    if (status) driver.status = status;

    if (assignedBus !== undefined) {
      if (driver.assignedBus && String(driver.assignedBus) !== String(assignedBus)) {
        await Bus.findByIdAndUpdate(driver.assignedBus, { assignedDriver: null });
      }
      driver.assignedBus = assignedBus || null;
      if (assignedBus) {
        await Bus.findByIdAndUpdate(assignedBus, { assignedDriver: driver._id });
      }
    }

    await driver.save();

    const updated = await Driver.findById(driver._id)
      .populate('user', 'fullName email mobileNumber isActive')
      .populate('assignedBus', 'busNumber registrationNumber');

    return res.status(200).json({
      success: true,
      message: 'Driver updated successfully.',
      driver: updated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete driver
 * DELETE /api/drivers/:id
 */
exports.deleteDriver = async (req, res) => {
  try {
    const driver = await Driver.findById(req.params.id);
    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    if (driver.assignedBus) {
      await Bus.findByIdAndUpdate(driver.assignedBus, { assignedDriver: null });
    }

    await User.findByIdAndDelete(driver.user);
    await Driver.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Driver deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get current logged in driver's dashboard data
 * GET /api/drivers/me/dashboard
 */
exports.getMyDriverDashboard = async (req, res) => {
  try {
    const driver = await Driver.findOne({ user: req.user._id })
      .populate({
        path: 'assignedBus',
        populate: {
          path: 'assignedRoute',
          populate: { path: 'stops.stop' },
        },
      })
      .populate({
        path: 'currentTrip',
        populate: { path: 'route', populate: { path: 'stops.stop' } },
      });

    if (!driver) {
      return res.status(404).json({
        success: false,
        message: 'Driver profile not found.',
      });
    }

    // Active trip check
    let activeTrip = driver.currentTrip;
    if (!activeTrip && driver.assignedBus) {
      activeTrip = await Trip.findOne({
        bus: driver.assignedBus._id,
        status: { $in: ['in_progress', 'delayed'] },
      }).populate({ path: 'route', populate: { path: 'stops.stop' } });
    }

    // List of student passengers on this bus
    let students = [];
    if (driver.assignedBus) {
      students = await Student.find({ assignedBus: driver.assignedBus._id })
        .populate('user', 'fullName email mobileNumber')
        .populate('assignedStop', 'name address order');
    }

    // Recent past trips
    const recentTrips = await Trip.find({ driver: driver._id, status: 'completed' })
      .populate('route', 'name code')
      .sort({ endTime: -1 })
      .limit(5);

    return res.status(200).json({
      success: true,
      driver,
      bus: driver.assignedBus,
      route: driver.assignedBus?.assignedRoute,
      activeTrip,
      students,
      recentTrips,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
