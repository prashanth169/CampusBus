const Student = require('../models/Student');
const Driver = require('../models/Driver');
const DriverAccessRequest = require('../models/DriverAccessRequest');
const Bus = require('../models/Bus');
const Trip = require('../models/Trip');
const Attendance = require('../models/Attendance');
const Route = require('../models/Route');
const College = require('../models/College');
const { isEmailConfigured } = require('../services/emailService');
const { isSmsConfigured } = require('../services/smsService');
const { isGoogleMapsConfigured } = require('../services/routingService');
const { isDatabaseInMemory } = require('../config/db');
const { resolveAdminCollegeScope } = require('../middleware/auth');

/**
 * Get comprehensive analytics for Admin Dashboard (college-scoped for college admins)
 * GET /api/analytics/dashboard
 */
exports.getAdminStats = async (req, res) => {
  try {
    const scopeCollegeId = resolveAdminCollegeScope(req, req.query.collegeId);
    if (req.user.role === 'admin' && !scopeCollegeId) {
      return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
    }

    const collegeFilter = scopeCollegeId ? { collegeId: scopeCollegeId } : {};
    const todayStr = new Date().toISOString().split('T')[0];

    const [
      totalStudents,
      totalDrivers,
      pendingDriverRequests,
      totalBuses,
      activeBuses,
      totalRoutes,
      totalColleges,
      ongoingTrips,
      completedTripsToday,
      delayedBuses,
      todayAttendanceRecords,
    ] = await Promise.all([
      Student.countDocuments(collegeFilter),
      Driver.countDocuments(collegeFilter),
      DriverAccessRequest.countDocuments({ ...collegeFilter, status: 'PENDING' }),
      Bus.countDocuments(collegeFilter),
      Bus.countDocuments({ ...collegeFilter, status: { $in: ['active', 'on_trip'] } }),
      Route.countDocuments({ ...collegeFilter, active: true }),
      College.countDocuments({ status: 'approved', isActive: { $ne: false } }),
      Trip.countDocuments({ ...collegeFilter, status: { $in: ['in_progress', 'delayed'] } }),
      Trip.countDocuments({
        ...collegeFilter,
        status: 'completed',
        updatedAt: { $gte: new Date(todayStr) },
      }),
      Trip.countDocuments({ ...collegeFilter, status: 'delayed' }),
      Attendance.find({ ...collegeFilter, date: todayStr }),
    ]);

    const presentToday = todayAttendanceRecords.filter((a) => a.status === 'present').length;
    const attendancePercentage =
      totalStudents > 0 ? Math.min(100, Math.round((presentToday / totalStudents) * 100)) : 0;

    const buses = await Bus.find(collegeFilter).select('capacity assignedRoute');
    const totalCapacity = buses.reduce((acc, b) => acc + (b.capacity || 40), 0);
    const capacityUtilization =
      totalCapacity > 0 ? Math.min(100, Math.round((totalStudents / totalCapacity) * 100)) : 0;

    // Real 7-day trip counts from DB (no random mock numbers)
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateString = d.toISOString().split('T')[0];
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });

      const startOfDay = new Date(dateString);
      const endOfDay = new Date(dateString);
      endOfDay.setDate(endOfDay.getDate() + 1);

      const count = await Trip.countDocuments({
        ...collegeFilter,
        createdAt: { $gte: startOfDay, $lt: endOfDay },
      });

      last7Days.push({
        date: dateString,
        day: dayName,
        trips: count,
      });
    }

    const busStatusCounts = {
      on_trip: await Bus.countDocuments({ ...collegeFilter, status: 'on_trip' }),
      active: await Bus.countDocuments({ ...collegeFilter, status: 'active' }),
      inactive: await Bus.countDocuments({ ...collegeFilter, status: 'inactive' }),
      maintenance: await Bus.countDocuments({ ...collegeFilter, status: 'maintenance' }),
    };

    const totalCompletedOrActiveTrips = await Trip.countDocuments({
      ...collegeFilter,
      status: { $in: ['in_progress', 'completed', 'delayed'] },
    });
    const totalDelayedHistorical = await Trip.countDocuments({ ...collegeFilter, status: 'delayed' });
    const punctualityRate =
      totalCompletedOrActiveTrips > 0
        ? Math.round(((totalCompletedOrActiveTrips - totalDelayedHistorical) / totalCompletedOrActiveTrips) * 100)
        : 100;

    return res.status(200).json({
      success: true,
      stats: {
        totalStudents,
        totalDrivers,
        pendingDriverRequests,
        totalBuses,
        activeBuses,
        totalRoutes,
        totalColleges,
        ongoingTrips,
        completedTripsToday,
        delayedBuses,
        attendancePercentage,
        presentToday,
        capacityUtilization,
        totalCapacity,
        punctualityRate,
      },
      charts: {
        weeklyTrips: last7Days,
        busStatus: busStatusCounts,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get system integration health status
 * GET /api/analytics/system-health
 */
exports.getSystemHealth = async (req, res) => {
  try {
    const isMemory = isDatabaseInMemory();
    const emailConfigured = isEmailConfigured();
    const smsConfigured = isSmsConfigured();
    const googleMapsConfigured = isGoogleMapsConfigured();
    const googleOAuthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

    return res.status(200).json({
      success: true,
      health: {
        database: {
          connected: true,
          mode: isMemory ? 'In-Memory (Development Mode)' : 'MongoDB Atlas (Production)',
          status: 'Operational',
        },
        email: {
          configured: emailConfigured,
          provider: 'Gmail SMTP (Nodemailer)',
          status: emailConfigured ? 'Operational' : 'Not Configured',
          sender: process.env.EMAIL_USER || 'Not Configured',
        },
        sms: {
          configured: smsConfigured,
          provider: 'MSG91 SMS Gateway',
          status: smsConfigured ? 'Operational' : 'Not Configured',
          senderId: process.env.MSG91_SENDER_ID || 'BUSMATE',
        },
        googleOAuth: {
          configured: googleOAuthConfigured,
          provider: 'Google Identity OAuth 2.0',
          status: googleOAuthConfigured ? 'Operational' : 'Not Configured',
        },
        googleMaps: {
          configured: googleMapsConfigured,
          provider: googleMapsConfigured ? 'Google Maps JavaScript & Places API' : 'Leaflet + OpenStreetMap + Nominatim',
          status: 'Operational',
        },
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
