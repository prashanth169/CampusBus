const Student = require('../models/Student');
const User = require('../models/User');
const College = require('../models/College');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const Trip = require('../models/Trip');
const { fuzzyFilterAndRank } = require('../utils/fuzzySearch');
const { getLocalStartOfDay, getLocalDateParts, evaluateDailyScheduleStatus } = require('../utils/scheduleUtils');
const { calculateStudentTravelEta } = require('../services/routingService');
const { computeLiveTripProgress } = require('../services/tripProgressHelper');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');

/**
 * Get all students (scoped by college for admins)
 * GET /api/students
 */
exports.getAllStudents = async (req, res) => {
  try {
    const { search, busId, department, year, collegeId: qCollegeId } = req.query;
    const scopeCollegeId = resolveAdminCollegeScope(req, qCollegeId);
    const query = {};

    if (scopeCollegeId) {
      query.collegeId = scopeCollegeId;
    } else if (req.user.role === 'admin') {
      return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
    }

    if (busId) query.assignedBus = busId;
    if (department) query.department = department;
    if (year) query.year = year;

    let students = await Student.find(query)
      .populate('user', 'fullName email mobileNumber isActive avatar emailVerified collegeId collegeName')
      .populate('collegeId', 'collegeName code')
      .populate('assignedBus', 'busNumber registrationNumber status')
      .populate('assignedRoute', 'name code')
      .populate('assignedStop', 'name address')
      .sort({ createdAt: -1 });

    if (search && search.trim()) {
      students = fuzzyFilterAndRank(students, search.trim(), (st) => [
        st.rollNumber,
        st.user?.fullName,
        st.user?.email,
        st.user?.mobileNumber,
        st.assignedBus?.busNumber,
        st.assignedStop?.name,
      ]);
    }

    return res.status(200).json({
      success: true,
      count: students.length,
      students,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get student by ID
 * GET /api/students/:id
 */
exports.getStudentById = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id)
      .populate('user', 'fullName email mobileNumber isActive avatar collegeName collegeId')
      .populate('collegeId', 'collegeName code')
      .populate('assignedBus')
      .populate('assignedRoute')
      .populate('assignedStop');

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (req.user.role === 'admin' && !assertCollegeAccess(req, student.collegeId?._id || student.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to another college.' });
    }

    return res.status(200).json({
      success: true,
      student,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create student (Admin / Superadmin)
 * POST /api/students
 */
exports.createStudent = async (req, res) => {
  try {
    const {
      fullName,
      email,
      password,
      mobileNumber,
      rollNumber,
      department,
      year,
      assignedBus,
      assignedStop,
      assignedRoute,
      guardianName,
      guardianPhone,
      emergencyContact,
      collegeId: bodyCollegeId,
    } = req.body;

    const targetCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College selection is required.' });
    }

    if (!fullName || !email || !rollNumber) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and roll number are required.',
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

    const existingStudent = await Student.findOne({ rollNumber: rollNumber.toUpperCase().trim() });
    if (existingStudent) {
      return res.status(400).json({
        success: false,
        message: 'A student with this roll number already exists.',
      });
    }

    const userPassword = password || 'CampusBus@123';

    const user = new User({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      password: userPassword,
      mobileNumber: mobileNumber || undefined,
      role: 'student',
      collegeId: college._id,
      collegeName: college.collegeName,
      emailVerified: true,
      approvalStatus: 'approved',
      isActive: true,
    });
    await user.save();

    const student = new Student({
      user: user._id,
      collegeId: college._id,
      rollNumber: rollNumber.toUpperCase().trim(),
      department: department || 'Engineering',
      year: year || '1st Year',
      assignedBus: assignedBus || null,
      assignedStop: assignedStop || null,
      assignedRoute: assignedRoute || null,
      guardianName: guardianName || '',
      guardianPhone: guardianPhone || '',
      emergencyContact: emergencyContact || '',
    });
    await student.save();

    const populatedStudent = await Student.findById(student._id)
      .populate('user', 'fullName email mobileNumber')
      .populate('collegeId', 'collegeName code')
      .populate('assignedBus', 'busNumber')
      .populate('assignedStop', 'name');

    return res.status(201).json({
      success: true,
      message: 'Student account created successfully.',
      student: populatedStudent,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update student
 * PUT /api/students/:id
 */
exports.updateStudent = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (!assertCollegeAccess(req, student.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to another college.' });
    }

    const {
      fullName,
      email,
      mobileNumber,
      rollNumber,
      department,
      year,
      assignedBus,
      assignedStop,
      assignedRoute,
      guardianName,
      guardianPhone,
      emergencyContact,
      passStatus,
      isActive,
    } = req.body;

    if (fullName || email || mobileNumber !== undefined || isActive !== undefined) {
      const user = await User.findById(student.user);
      if (user) {
        if (fullName) user.fullName = fullName.trim();
        if (email) user.email = email.toLowerCase().trim();
        if (mobileNumber !== undefined) user.mobileNumber = mobileNumber || undefined;
        if (isActive !== undefined) user.isActive = isActive;
        await user.save();
      }
    }

    if (rollNumber) student.rollNumber = rollNumber.toUpperCase().trim();
    if (department) student.department = department;
    if (year) student.year = year;
    if (assignedBus !== undefined) student.assignedBus = assignedBus || null;
    if (assignedStop !== undefined) student.assignedStop = assignedStop || null;
    if (assignedRoute !== undefined) student.assignedRoute = assignedRoute || null;
    if (guardianName !== undefined) student.guardianName = guardianName;
    if (guardianPhone !== undefined) student.guardianPhone = guardianPhone;
    if (emergencyContact !== undefined) student.emergencyContact = emergencyContact;
    if (passStatus) student.passStatus = passStatus;

    await student.save();

    const updated = await Student.findById(student._id)
      .populate('user', 'fullName email mobileNumber isActive')
      .populate('collegeId', 'collegeName code')
      .populate('assignedBus', 'busNumber registrationNumber')
      .populate('assignedRoute', 'name code')
      .populate('assignedStop', 'name address');

    return res.status(200).json({
      success: true,
      message: 'Student updated successfully.',
      student: updated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete student
 * DELETE /api/students/:id
 */
exports.deleteStudent = async (req, res) => {
  try {
    const student = await Student.findById(req.params.id);
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
    }

    if (!assertCollegeAccess(req, student.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Student belongs to another college.' });
    }

    await User.findByIdAndDelete(student.user);
    await Student.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Student deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get current logged in student's tracking dashboard data
 * GET /api/students/me/dashboard
 */
exports.getMyStudentDashboard = async (req, res) => {
  try {
    let student = await Student.findOne({ user: req.user._id })
      .populate('user', 'fullName email mobileNumber avatar collegeName collegeId')
      .populate('collegeId', 'collegeName code location address latitude longitude')
      .populate({
        path: 'assignedBus',
        populate: {
          path: 'assignedDriver',
          populate: { path: 'user', select: 'fullName avatar' },
        },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('assignedStop');

    // Auto-create Student profile if a legacy student user doesn't have a Student document yet
    if (!student && req.user.role === 'student') {
      student = await Student.create({
        user: req.user._id,
        collegeId: req.user.collegeId || null,
      });
      student = await Student.findById(student._id)
        .populate('user', 'fullName email mobileNumber avatar collegeName collegeId')
        .populate('collegeId', 'collegeName code location address latitude longitude');
    }

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student profile not found for this user account.',
      });
    }

    if (student.assignedRoute?.stops) {
      student.assignedRoute.stops.sort((a, b) => a.order - b.order);
    }

    const now = new Date();
    const localStartOfDay = getLocalStartOfDay(now);

    let activeTrip = null;
    let todayTrips = [];
    let progress = null;
    let scheduleStatus = null;

    if (student.assignedBus) {
      [activeTrip, todayTrips] = await Promise.all([
        Trip.findOne({
          bus: student.assignedBus._id,
          status: { $in: ['in_progress', 'delayed'] },
        })
          .populate({
            path: 'driver',
            populate: { path: 'user', select: 'fullName' },
          })
          .populate({
            path: 'route',
            populate: { path: 'stops.stop' },
          }),
        Trip.find({
          bus: student.assignedBus._id,
          $or: [
            { serviceDate: getLocalDateParts(now).dateKey },
            { startTime: { $gte: localStartOfDay } },
            { createdAt: { $gte: localStartOfDay } },
          ],
        })
          .select('status tripType direction serviceDate startTime endTime currentStopIndex')
          .lean(),
      ]);

      const busLoc = student.assignedBus.currentLocation;
      if (activeTrip && busLoc) {
        progress = await computeLiveTripProgress({
          route: student.assignedRoute?.toObject ? student.assignedRoute.toObject() : student.assignedRoute,
          trip: activeTrip,
          latitude: busLoc.latitude,
          longitude: busLoc.longitude,
          speed: busLoc.speed,
          heading: busLoc.heading,
          updatedAt: busLoc.updatedAt,
          college: student.collegeId,
          now,
        });
      }
    }

    if (student.assignedRoute) {
      scheduleStatus = evaluateDailyScheduleStatus({
        route: student.assignedRoute.toObject ? student.assignedRoute.toObject() : student.assignedRoute,
        todayTrips,
        activeTrip,
        targetStopId: student.assignedStop?._id || null,
        now,
      });
    }

    return res.status(200).json({
      success: true,
      student,
      college: student.collegeId,
      bus: student.assignedBus,
      route: student.assignedRoute,
      assignedStop: student.assignedStop,
      activeTrip,
      scheduleStatus,
      gpsStatus: progress?.gpsStatus || 'offline',
      etaAvailable: Boolean(activeTrip && progress?.etaAvailable),
      etaMessage: progress?.etaMessage || null,
      trafficAware: Boolean(progress?.trafficAware),
      passedStopIds: progress?.passedStopIds || [],
      upcomingStops: progress?.upcomingStops || [],
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update current student's profile & preferred boarding bus/stop within their college
 * PUT /api/students/me/profile
 */
exports.updateMyProfile = async (req, res) => {
  try {
    const {
      fullName,
      mobileNumber,
      department,
      year,
      rollNumber,
      assignedBus,
      assignedRoute,
      assignedStop,
    } = req.body;

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (fullName !== undefined && String(fullName).trim()) {
      user.fullName = String(fullName).trim();
    }
    if (mobileNumber !== undefined) {
      const cleaned = String(mobileNumber).trim();
      user.mobileNumber = cleaned || undefined;
    }
    await user.save();

    let student = await Student.findOne({ user: user._id });
    if (!student) {
      student = new Student({ user: user._id, collegeId: user.collegeId || null });
    }

    if (department !== undefined) student.department = String(department).trim();
    if (year !== undefined) student.year = String(year).trim();
    if (rollNumber !== undefined && String(rollNumber).trim()) {
      student.rollNumber = String(rollNumber).trim();
    }

    const studentCollegeId = student.collegeId || user.collegeId;

    if (assignedBus !== undefined) {
      if (!assignedBus) {
        student.assignedBus = null;
        if (assignedRoute === undefined) student.assignedRoute = null;
      } else {
        const busDoc = await Bus.findById(assignedBus);
        if (!busDoc) {
          return res.status(404).json({ success: false, message: 'Selected bus not found.' });
        }
        if (studentCollegeId && String(busDoc.collegeId) !== String(studentCollegeId)) {
          return res.status(403).json({
            success: false,
            message: 'You can only select a bus belonging to your college.',
          });
        }
        student.assignedBus = busDoc._id;
        if (assignedRoute === undefined && busDoc.assignedRoute) {
          student.assignedRoute = busDoc.assignedRoute;
        }
      }
    }

    if (assignedRoute !== undefined) {
      if (!assignedRoute) {
        student.assignedRoute = null;
      } else {
        const routeDoc = await Route.findById(assignedRoute);
        if (!routeDoc) {
          return res.status(404).json({ success: false, message: 'Selected route not found.' });
        }
        if (studentCollegeId && String(routeDoc.collegeId) !== String(studentCollegeId)) {
          return res.status(403).json({
            success: false,
            message: 'You can only select a route belonging to your college.',
          });
        }
        student.assignedRoute = routeDoc._id;
      }
    }

    if (assignedStop !== undefined) {
      student.assignedStop = assignedStop || null;
    }

    await student.save();

    const populated = await Student.findById(student._id)
      .populate('user', 'fullName email mobileNumber avatar collegeName collegeId')
      .populate('collegeId', 'collegeName code location address')
      .populate({
        path: 'assignedBus',
        populate: { path: 'assignedDriver', populate: { path: 'user', select: 'fullName' } },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('assignedStop');

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        mobileNumber: user.mobileNumber || '',
        role: user.role,
        collegeId: user.collegeId || null,
        collegeName: user.collegeName || '',
        avatar: user.avatar || '',
      },
      student: populated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Calculate real street route & ETA from student's current GPS position to target stop
 * for Walking, Bike, or Car travel mode.
 * POST /api/students/me/travel-eta
 */
exports.getMyTravelEta = async (req, res) => {
  try {
    const { originLat, originLng, destLat, destLng, mode = 'walking' } = req.body;
    const oLat = Number(originLat);
    const oLng = Number(originLng);
    const dLat = Number(destLat);
    const dLng = Number(destLng);

    if (!Number.isFinite(oLat) || !Number.isFinite(oLng) || !Number.isFinite(dLat) || !Number.isFinite(dLng)) {
      return res.status(400).json({
        success: false,
        message: 'Valid student GPS coordinates and stop coordinates are required.',
      });
    }

    const result = await calculateStudentTravelEta({
      originLat: oLat,
      originLng: oLng,
      destLat: dLat,
      destLng: dLng,
      mode,
    });

    if (!result.success) {
      return res.status(200).json({
        success: false,
        etaAvailable: false,
        message: result.error,
        googleMapsUrl: result.googleMapsUrl,
      });
    }

    return res.status(200).json(result);
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
