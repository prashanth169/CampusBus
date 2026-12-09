const Student = require('../models/Student');
const User = require('../models/User');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');

/**
 * Get all students
 * GET /api/students
 */
exports.getAllStudents = async (req, res) => {
  try {
    const { search, busId, department, year } = req.query;
    const query = {};

    if (busId) {
      query.assignedBus = busId;
    }
    if (department) {
      query.department = department;
    }
    if (year) {
      query.year = year;
    }

    let students = await Student.find(query)
      .populate('user', 'fullName email mobileNumber isActive avatar')
      .populate('assignedBus', 'busNumber registrationNumber status')
      .populate('assignedRoute', 'name code')
      .populate('assignedStop', 'name address')
      .sort({ createdAt: -1 });

    if (search) {
      const s = search.toLowerCase();
      students = students.filter(
        (st) =>
          st.rollNumber.toLowerCase().includes(s) ||
          st.user?.fullName.toLowerCase().includes(s) ||
          st.user?.email.toLowerCase().includes(s) ||
          st.user?.mobileNumber?.includes(s)
      );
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
      .populate('user', 'fullName email mobileNumber isActive avatar collegeName')
      .populate('assignedBus')
      .populate('assignedRoute')
      .populate('assignedStop');

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found.' });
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
 * Create student (User + Student)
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
    } = req.body;

    if (!fullName || !email || !rollNumber) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and roll number are required.',
      });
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

    // Default password if not provided
    const userPassword = password || 'CampusBus@123';

    const user = new User({
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      password: userPassword,
      mobileNumber: mobileNumber || '',
      role: 'student',
    });
    await user.save();

    const student = new Student({
      user: user._id,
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

    // Update User
    if (fullName || email || mobileNumber !== undefined || isActive !== undefined) {
      const user = await User.findById(student.user);
      if (user) {
        if (fullName) user.fullName = fullName.trim();
        if (email) user.email = email.toLowerCase().trim();
        if (mobileNumber !== undefined) user.mobileNumber = mobileNumber;
        if (isActive !== undefined) user.isActive = isActive;
        await user.save();
      }
    }

    // Update Student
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
    const student = await Student.findOne({ user: req.user._id })
      .populate({
        path: 'assignedBus',
        populate: {
          path: 'assignedDriver',
          populate: { path: 'user', select: 'fullName mobileNumber avatar' },
        },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('assignedStop');

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student profile not found for this user account.',
      });
    }

    if (student.assignedRoute?.stops) {
      student.assignedRoute.stops.sort((a, b) => a.order - b.order);
    }

    let activeTrip = null;
    if (student.assignedBus) {
      activeTrip = await Trip.findOne({
        bus: student.assignedBus._id,
        status: { $in: ['in_progress', 'delayed'] },
      })
        .populate({
          path: 'driver',
          populate: { path: 'user', select: 'fullName mobileNumber' },
        })
        .populate({
          path: 'route',
          populate: { path: 'stops.stop' },
        });
    }

    return res.status(200).json({
      success: true,
      student,
      bus: student.assignedBus,
      route: student.assignedRoute,
      assignedStop: student.assignedStop,
      activeTrip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
