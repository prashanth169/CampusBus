const Attendance = require('../models/Attendance');
const Student = require('../models/Student');
const Bus = require('../models/Bus');
const { resolveAdminCollegeScope } = require('../middleware/auth');

/**
 * Record student attendance (boarding or arrival)
 * POST /api/attendance
 */
exports.recordAttendance = async (req, res) => {
  try {
    const { studentId, busId, stopId, tripId, type = 'boarding', status = 'present' } = req.body;

    if (!studentId || !busId) {
      return res.status(400).json({
        success: false,
        message: 'Student ID and Bus ID are required.',
      });
    }

    const bus = await Bus.findById(busId).select('collegeId');
    const collegeId = bus?.collegeId || req.user.collegeId || null;
    const todayDate = new Date().toISOString().split('T')[0];

    const record = await Attendance.findOneAndUpdate(
      { student: studentId, date: todayDate, type },
      {
        collegeId,
        student: studentId,
        bus: busId,
        trip: tripId || null,
        stop: stopId || null,
        date: todayDate,
        time: new Date(),
        type,
        status,
        markedBy: req.user.role === 'driver' ? 'driver' : 'admin',
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )
      .populate('student')
      .populate('stop');

    return res.status(200).json({
      success: true,
      message: `Attendance recorded: ${status}`,
      record,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get attendance history for logged-in student
 * GET /api/attendance/my
 */
exports.getMyAttendance = async (req, res) => {
  try {
    const student = await Student.findOne({ user: req.user._id });
    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found.' });
    }

    const records = await Attendance.find({ student: student._id })
      .populate('bus', 'busNumber')
      .populate('stop', 'name')
      .sort({ date: -1, time: -1 })
      .limit(60);

    const totalDays = records.length;
    const presentCount = records.filter((r) => r.status === 'present').length;
    const rate = totalDays > 0 ? Math.round((presentCount / totalDays) * 100) : 100;

    return res.status(200).json({
      success: true,
      records,
      stats: {
        totalDays,
        presentCount,
        rate,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get daily attendance for admin or driver (college-scoped for admins)
 * GET /api/attendance/daily
 */
exports.getDailyAttendance = async (req, res) => {
  try {
    const { busId, date = new Date().toISOString().split('T')[0], collegeId: qCollegeId } = req.query;
    const query = { date };

    if (req.user.role === 'admin') {
      const scopeCollegeId = resolveAdminCollegeScope(req);
      if (!scopeCollegeId) {
        return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
      }
      query.collegeId = scopeCollegeId;
    } else if (req.user.role === 'superadmin' && qCollegeId) {
      query.collegeId = qCollegeId;
    }

    if (busId) {
      query.bus = busId;
    }

    const records = await Attendance.find(query)
      .populate({
        path: 'student',
        populate: [
          { path: 'user', select: 'fullName email mobileNumber' },
          { path: 'assignedStop', select: 'name' },
        ],
      })
      .populate('bus', 'busNumber')
      .populate('stop', 'name')
      .sort({ time: -1 });

    return res.status(200).json({
      success: true,
      date,
      count: records.length,
      records,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
