const Driver = require('../models/Driver');
const DriverAccessRequest = require('../models/DriverAccessRequest');
const User = require('../models/User');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const Student = require('../models/Student');
const College = require('../models/College');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');
const { sendEmail } = require('../services/emailService');
const { createAndSendNotification } = require('../services/notificationService');
const { computeLiveTripProgress } = require('../services/tripProgressHelper');
const { fuzzyFilterAndRank } = require('../utils/fuzzySearch');
const { validateEmail, validateMobile, validatePasswordStrength } = require('../utils/validators');
const { verifyGoogleRegistrationToken } = require('./authController');

async function handleCreateDriverRequest({ body, verifiedGoogle = null }) {
  const {
    fullName,
    email,
    mobileNumber,
    licenseNumber,
    licenseDetails,
    licenseExpiry,
    address,
    collegeId,
    experienceYears,
    emergencyContact,
    additionalDetails,
    password,
    confirmPassword,
  } = body;

  const effectiveEmail = verifiedGoogle ? verifiedGoogle.email : email;

  if (!fullName || !fullName.trim()) {
    return { status: 400, payload: { success: false, message: 'Full name is required.' } };
  }
  if (!validateEmail(effectiveEmail)) {
    return { status: 400, payload: { success: false, message: 'Valid email address is required.' } };
  }
  if (!validateMobile(mobileNumber)) {
    return { status: 400, payload: { success: false, message: 'Valid 10-digit mobile number is required.' } };
  }
  if (!licenseNumber || !licenseNumber.trim()) {
    return { status: 400, payload: { success: false, message: 'Driving licence number is required.' } };
  }
  if (!licenseDetails || !licenseDetails.trim()) {
    return { status: 400, payload: { success: false, message: 'Driving licence details are required.' } };
  }
  if (!address || !address.trim()) {
    return { status: 400, payload: { success: false, message: 'Residential address is required.' } };
  }
  if (!collegeId) {
    return {
      status: 400,
      payload: { success: false, message: 'Please select the college you are requesting access to.' },
    };
  }

  if (!verifiedGoogle) {
    if (!password || !confirmPassword) {
      return {
        status: 400,
        payload: { success: false, message: 'Password and confirm password are required.' },
      };
    }
    if (password !== confirmPassword) {
      return {
        status: 400,
        payload: { success: false, message: 'Password and confirm password do not match.' },
      };
    }
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      return { status: 400, payload: { success: false, message: strength.message } };
    }
  }

  const college = await College.findOne({ _id: collegeId, status: 'approved', isActive: { $ne: false } });
  if (!college) {
    return { status: 400, payload: { success: false, message: 'Selected college is invalid or inactive.' } };
  }

  const normalizedEmail = effectiveEmail.toLowerCase().trim();
  const cleanedMobile = mobileNumber.trim();
  const normalizedLicense = licenseNumber.toUpperCase().trim();

  const existingUser = await User.findOne(
    verifiedGoogle
      ? { $or: [{ email: normalizedEmail }, { googleId: verifiedGoogle.sub }] }
      : { email: normalizedEmail }
  );
  if (existingUser) {
    return { status: 409, payload: { success: false, message: 'An account with this email already exists.' } };
  }

  const mobileConflict = await User.findOne({ mobileNumber: cleanedMobile });
  if (mobileConflict) {
    return {
      status: 409,
      payload: { success: false, message: 'This mobile number is already registered.' },
    };
  }

  const existingLicense = await Driver.findOne({ licenseNumber: normalizedLicense });
  const existingPendingLicense = await DriverAccessRequest.findOne({
    licenseNumber: normalizedLicense,
    status: { $in: ['PENDING', 'APPROVED'] },
  });
  if (existingLicense || existingPendingLicense) {
    return {
      status: 409,
      payload: {
        success: false,
        message: 'A driver or pending request with this driving licence number already exists.',
      },
    };
  }

  const user = new User({
    fullName: fullName.trim(),
    email: normalizedEmail,
    mobileNumber: cleanedMobile,
    ...(verifiedGoogle
      ? { googleId: verifiedGoogle.sub, avatar: verifiedGoogle.avatar || '', authProvider: 'google' }
      : { password, authProvider: 'local' }),
    role: 'driver',
    collegeId: college._id,
    collegeName: college.collegeName,
    emailVerified: true,
    approvalStatus: 'pending',
    isActive: false,
  });
  await user.save();

  const request = await DriverAccessRequest.create({
    user: user._id,
    collegeId: college._id,
    fullName: fullName.trim(),
    email: normalizedEmail,
    mobileNumber: cleanedMobile,
    licenseNumber: normalizedLicense,
    licenseDetails: licenseDetails.trim(),
    licenseExpiry: licenseExpiry ? new Date(licenseExpiry) : null,
    address: address.trim(),
    experienceYears: Number(experienceYears) || 1,
    emergencyContact: (emergencyContact || '').trim(),
    additionalDetails: (additionalDetails || '').trim(),
    status: 'PENDING',
  });

  const collegeAdmins = await User.find({
    collegeId: college._id,
    role: 'admin',
    isActive: true,
  }).select('_id email fullName');

  const adminIds = collegeAdmins.map((a) => a._id);
  if (adminIds.length > 0) {
    await createAndSendNotification({
      collegeId: college._id,
      title: `New Driver Access Request: ${user.fullName}`,
      message: `${user.fullName} (Licence: ${normalizedLicense}) has requested driver access for ${college.collegeName}. Please review in Driver Management.`,
      type: 'driver_request',
      priority: 'high',
      targetRole: 'admin',
      targetUsers: adminIds,
      channels: { inApp: true, email: true, sms: false },
    });
  } else if (college.contactEmail) {
    await sendEmail({
      to: college.contactEmail,
      subject: `New Driver Access Request - ${college.collegeName}`,
      text: `${user.fullName} (${normalizedEmail}, Licence: ${normalizedLicense}) requested driver access for ${college.collegeName}.`,
    });
  }

  return {
    status: 201,
    payload: {
      success: true,
      message: `Your driver registration request for ${college.collegeName} has been submitted and is pending administrator approval.`,
      request: {
        _id: request._id,
        status: request.status,
        collegeName: college.collegeName,
      },
    },
  };
}

/**
 * Public Driver Registration & College Access Request
 * POST /api/drivers/register
 */
exports.registerDriverRequest = async (req, res) => {
  try {
    const result = await handleCreateDriverRequest({ body: req.body });
    return res.status(result.status).json(result.payload);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Google-Authenticated Driver Registration & College Access Request
 * POST /api/drivers/register/google
 */
exports.registerGoogleDriverRequest = async (req, res) => {
  try {
    const { googleRegistrationToken } = req.body;
    if (!googleRegistrationToken) {
      return res.status(400).json({
        success: false,
        message: 'Google authentication token is required. Please click Continue with Google first.',
      });
    }

    let verifiedGoogle;
    try {
      verifiedGoogle = verifyGoogleRegistrationToken(googleRegistrationToken);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: err.message || 'Google verification expired. Please authenticate with Google again.',
      });
    }

    const result = await handleCreateDriverRequest({ body: req.body, verifiedGoogle });
    return res.status(result.status).json(result.payload);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * List driver access requests (Admin scoped to their college, Superadmin sees all or filtered)
 * GET /api/drivers/requests
 */
exports.getDriverRequests = async (req, res) => {
  try {
    const { status, collegeId: qCollegeId } = req.query;
    const scopeCollegeId = resolveAdminCollegeScope(req, qCollegeId);

    const query = {};
    if (scopeCollegeId) {
      query.collegeId = scopeCollegeId;
    } else if (req.user.role === 'admin') {
      return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
    }

    if (status) {
      query.status = status.toUpperCase();
    }

    const requests = await DriverAccessRequest.find(query)
      .populate('collegeId', 'collegeName code location')
      .populate('reviewedBy', 'fullName email')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: requests.length,
      requests,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Approve driver access request
 * POST /api/drivers/requests/:id/approve
 */
exports.approveDriverRequest = async (req, res) => {
  try {
    const request = await DriverAccessRequest.findById(req.params.id).populate('collegeId', 'collegeName');
    if (!request) {
      return res.status(404).json({ success: false, message: 'Driver request not found.' });
    }

    if (!assertCollegeAccess(req, request.collegeId?._id || request.collegeId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only approve driver requests for your assigned college.',
      });
    }

    if (request.status === 'APPROVED') {
      return res.status(400).json({ success: false, message: 'This request has already been approved.' });
    }

    const collegeId = request.collegeId?._id || request.collegeId;
    const collegeName = request.collegeId?.collegeName || '';

    const user = await User.findById(request.user);
    if (!user) {
      return res.status(404).json({ success: false, message: 'Associated user account not found.' });
    }

    user.isActive = true;
    user.approvalStatus = 'approved';
    user.approvalReason = 'Approved by College Administrator';
    user.approvedAt = new Date();
    user.approvedBy = req.user._id;
    user.collegeId = collegeId;
    user.collegeName = collegeName;
    await user.save();

    let driver = await Driver.findOne({ user: user._id });
    if (!driver) {
      driver = await Driver.create({
        user: user._id,
        collegeId,
        licenseNumber: request.licenseNumber,
        licenseDetails: request.licenseDetails,
        licenseExpiry: request.licenseExpiry,
        address: request.address,
        experienceYears: request.experienceYears || 1,
        emergencyContact: request.emergencyContact || '',
        additionalDetails: request.additionalDetails || '',
        assignedBus: req.body?.assignedBus || null,
        status: 'available',
        approvalStatus: 'APPROVED',
      });
    } else {
      driver.collegeId = collegeId;
      driver.approvalStatus = 'APPROVED';
      if (req.body?.assignedBus) driver.assignedBus = req.body.assignedBus;
      await driver.save();
    }

    if (req.body?.assignedBus) {
      await Bus.findByIdAndUpdate(req.body.assignedBus, { assignedDriver: driver._id });
    }

    request.status = 'APPROVED';
    request.driver = driver._id;
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    request.rejectionReason = '';
    await request.save();

    await sendEmail({
      to: user.email,
      subject: `Driver Account Approved - ${collegeName || 'Campus Bus Mate'}`,
      text: `Hello ${user.fullName},\n\nCongratulations! Your driver registration request for ${collegeName} has been approved by the administrator.\nYou can now log in to Campus Bus Mate using your registered email and password.\n\nRegards,\nCampus Bus Mate Team`,
    });

    await createAndSendNotification({
      collegeId,
      title: 'Driver Access Approved',
      message: `Your driver account for ${collegeName} has been approved. You can now access the driver portal.`,
      type: 'driver_approval',
      priority: 'high',
      targetRole: 'driver',
      targetUsers: [user._id],
      channels: { inApp: true, email: false, sms: false },
    });

    return res.status(200).json({
      success: true,
      message: `Driver ${user.fullName} approved and activated for ${collegeName}.`,
      request,
      driver,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Reject driver access request
 * POST /api/drivers/requests/:id/reject
 */
exports.rejectDriverRequest = async (req, res) => {
  try {
    const { reason = 'Your application did not meet institutional verification requirements.' } = req.body;
    const request = await DriverAccessRequest.findById(req.params.id).populate('collegeId', 'collegeName');
    if (!request) {
      return res.status(404).json({ success: false, message: 'Driver request not found.' });
    }

    if (!assertCollegeAccess(req, request.collegeId?._id || request.collegeId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: You can only reject driver requests for your assigned college.',
      });
    }

    const user = await User.findById(request.user);
    if (user) {
      user.isActive = false;
      user.approvalStatus = 'rejected';
      user.approvalReason = reason;
      user.approvedAt = new Date();
      user.approvedBy = req.user._id;
      await user.save();
    }

    request.status = 'REJECTED';
    request.reviewedBy = req.user._id;
    request.reviewedAt = new Date();
    request.rejectionReason = reason;
    await request.save();

    const collegeName = request.collegeId?.collegeName || 'the selected college';
    await sendEmail({
      to: request.email,
      subject: `Driver Access Request Update - ${collegeName}`,
      text: `Hello ${request.fullName},\n\nYour driver access request for ${collegeName} was not approved.\nReason: ${reason}\n\nPlease contact the college transport office if you believe this is an error.\n\nRegards,\nCampus Bus Mate Team`,
    });

    return res.status(200).json({
      success: true,
      message: `Driver request for ${request.fullName} has been rejected.`,
      request,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get all approved drivers (scoped by college for admins)
 * GET /api/drivers
 */
exports.getAllDrivers = async (req, res) => {
  try {
    const { status, search, collegeId: qCollegeId } = req.query;
    const scopeCollegeId = resolveAdminCollegeScope(req, qCollegeId);
    const query = {};

    if (scopeCollegeId) {
      query.collegeId = scopeCollegeId;
    } else if (req.user.role === 'admin') {
      return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
    }

    if (status) {
      query.status = status;
    }

    let drivers = await Driver.find(query)
      .populate('user', 'fullName email mobileNumber isActive avatar approvalStatus collegeId collegeName')
      .populate('collegeId', 'collegeName code')
      .populate('assignedBus', 'busNumber registrationNumber status')
      .populate('currentTrip')
      .sort({ createdAt: -1 });

    if (search && search.trim()) {
      drivers = fuzzyFilterAndRank(drivers, search.trim(), (d) => [
        d.licenseNumber,
        d.user?.fullName,
        d.user?.email,
        d.user?.mobileNumber,
        d.assignedBus?.busNumber,
      ]);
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
      .populate('user', 'fullName email mobileNumber isActive avatar collegeId collegeName')
      .populate('collegeId', 'collegeName code')
      .populate({
        path: 'assignedBus',
        populate: { path: 'assignedRoute', populate: { path: 'stops.stop' } },
      })
      .populate('currentTrip');

    if (!driver) {
      return res.status(404).json({ success: false, message: 'Driver not found.' });
    }

    if (req.user.role === 'admin' && !assertCollegeAccess(req, driver.collegeId?._id || driver.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Driver belongs to another college.' });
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
 * Create driver directly (Admin / Superadmin)
 * POST /api/drivers
 */
exports.createDriver = async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      mobileNumber,
      licenseNumber,
      licenseDetails,
      address,
      experienceYears,
      assignedBus,
      emergencyContact,
      collegeId: bodyCollegeId,
    } = req.body;

    const targetCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College selection is required for driver.' });
    }

    if (!fullName || !email || !licenseNumber) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and license number are required.',
      });
    }

    const college = await College.findById(targetCollegeId);
    if (!college) {
      return res.status(400).json({ success: false, message: 'Invalid college selected.' });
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
      mobileNumber: mobileNumber || undefined,
      role: 'driver',
      collegeId: college._id,
      collegeName: college.collegeName,
      emailVerified: true,
      approvalStatus: 'approved',
      isActive: true,
    });
    await user.save();

    const driver = new Driver({
      user: user._id,
      collegeId: college._id,
      licenseNumber: licenseNumber.toUpperCase().trim(),
      licenseDetails: licenseDetails || '',
      address: address || '',
      experienceYears: experienceYears || 1,
      assignedBus: assignedBus || null,
      emergencyContact: emergencyContact || '',
      approvalStatus: 'APPROVED',
    });
    await driver.save();

    if (assignedBus) {
      await Bus.findByIdAndUpdate(assignedBus, { assignedDriver: driver._id });
    }

    const populated = await Driver.findById(driver._id)
      .populate('user', 'fullName email mobileNumber')
      .populate('collegeId', 'collegeName code')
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

    if (!assertCollegeAccess(req, driver.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Driver belongs to another college.' });
    }

    const {
      fullName,
      email,
      mobileNumber,
      licenseNumber,
      licenseDetails,
      address,
      experienceYears,
      assignedBus,
      emergencyContact,
      status,
      isActive,
    } = req.body;

    if (fullName || email || mobileNumber !== undefined || isActive !== undefined) {
      const user = await User.findById(driver.user);
      if (user) {
        if (fullName) user.fullName = fullName.trim();
        if (email) user.email = email.toLowerCase().trim();
        if (mobileNumber !== undefined) user.mobileNumber = mobileNumber || undefined;
        if (isActive !== undefined) user.isActive = isActive;
        await user.save();
      }
    }

    if (licenseNumber) driver.licenseNumber = licenseNumber.toUpperCase().trim();
    if (licenseDetails !== undefined) driver.licenseDetails = licenseDetails;
    if (address !== undefined) driver.address = address;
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
      .populate('collegeId', 'collegeName code')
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

    if (!assertCollegeAccess(req, driver.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Driver belongs to another college.' });
    }

    if (driver.assignedBus) {
      await Bus.findByIdAndUpdate(driver.assignedBus, { assignedDriver: null });
    }

    await DriverAccessRequest.deleteMany({ user: driver.user });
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
      .populate('user', 'fullName email mobileNumber avatar')
      .populate('collegeId', 'collegeName code location')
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

    let activeTrip = driver.currentTrip;
    if (!activeTrip && driver.assignedBus) {
      activeTrip = await Trip.findOne({
        bus: driver.assignedBus._id,
        status: { $in: ['in_progress', 'delayed'] },
      }).populate({ path: 'route', populate: { path: 'stops.stop' } });
    }

    let students = [];
    if (driver.assignedBus) {
      students = await Student.find({ assignedBus: driver.assignedBus._id })
        .populate('user', 'fullName email mobileNumber')
        .populate('assignedStop', 'name address order');
    }

    const recentTrips = await Trip.find({ driver: driver._id, status: 'completed' })
      .populate('route', 'name code')
      .sort({ endTime: -1 })
      .limit(5);

    let liveProgress = null;
    const busLoc = driver.assignedBus?.currentLocation;
    if (activeTrip && busLoc && typeof busLoc.latitude === 'number' && typeof busLoc.longitude === 'number') {
      const targetRoute = activeTrip.route || driver.assignedBus?.assignedRoute;
      liveProgress = await computeLiveTripProgress({
        route: targetRoute?.toObject ? targetRoute.toObject() : targetRoute,
        trip: activeTrip,
        latitude: busLoc.latitude,
        longitude: busLoc.longitude,
        heading: busLoc.heading || 0,
        updatedAt: busLoc.updatedAt,
        college: driver.collegeId,
        now: new Date(),
      });
    }

    return res.status(200).json({
      success: true,
      driver,
      college: driver.collegeId,
      bus: driver.assignedBus,
      route: driver.assignedBus?.assignedRoute,
      activeTrip,
      students,
      recentTrips,
      etaAvailable: Boolean(liveProgress?.etaAvailable),
      etaMessage: liveProgress?.etaMessage || '',
      upcomingStops: liveProgress?.upcomingStops || [],
      nextStopInfo: liveProgress?.nextStopInfo || null,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
