const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const Route = require('../models/Route');
const Student = require('../models/Student');
const Trip = require('../models/Trip');
const College = require('../models/College');
const { computeLiveTripProgress } = require('../services/tripProgressHelper');
const { fuzzyFilterAndRank } = require('../utils/fuzzySearch');
const { getLocalStartOfDay, getLocalDateParts, evaluateDailyScheduleStatus } = require('../utils/scheduleUtils');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');

/**
 * Get all buses (supports collegeId, routeId, stopId, busNumber, search)
 * Admins are scoped strictly to their assigned college; students/superadmins can filter across colleges.
 * GET /api/buses
 */
exports.getAllBuses = async (req, res) => {
  try {
    const { status, search, collegeId: qCollegeId, routeId, stopId, busNumber } = req.query;
    const query = {};

    if (req.user?.role === 'admin') {
      const scopeCollegeId = resolveAdminCollegeScope(req);
      if (!scopeCollegeId) {
        return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
      }
      query.collegeId = scopeCollegeId;
    } else if (req.user?.role === 'student' || req.user?.role === 'driver') {
      let userCollegeId = req.user.collegeId;
      if (!userCollegeId && req.user.role === 'student') {
        const stu = await Student.findOne({ user: req.user._id }).select('collegeId').lean();
        userCollegeId = stu?.collegeId || null;
      }
      if (!userCollegeId) {
        return res.status(403).json({ success: false, message: 'Your account is not linked to a college.' });
      }
      if (qCollegeId && String(qCollegeId) !== String(userCollegeId)) {
        return res.status(403).json({
          success: false,
          message: 'Access denied: You can only view buses belonging to your college.',
        });
      }
      query.collegeId = userCollegeId;
    } else if (qCollegeId) {
      query.collegeId = qCollegeId;
    }

    if (status) {
      query.status = status;
    }

    if (routeId) {
      query.assignedRoute = routeId;
    }

    let buses = await Bus.find(query)
      .populate('collegeId', 'collegeName code location latitude longitude')
      .populate({
        path: 'assignedDriver',
        populate: {
          path: 'user',
          select: req.user?.role === 'student' ? 'fullName' : 'fullName email mobileNumber',
        },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('lastKnownStop')
      .lean();

    // Sort naturally by busNumber (BUS 11, BUS 12, ..., BUS 15, BUS 15A, ..., BUS 20)
    buses.sort((a, b) => {
      const codeA = (a.busNumber || '').replace(/BUS\s*/i, '');
      const codeB = (b.busNumber || '').replace(/BUS\s*/i, '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    });

    buses = buses.map((b) => {
      if (b.assignedRoute && b.assignedRoute.stops) {
        b.assignedRoute.stops = b.assignedRoute.stops.slice().sort((x, y) => x.order - y.order);
      }
      return b;
    });

    if (busNumber && busNumber.trim()) {
      const bTerm = busNumber.trim().toLowerCase();
      buses = buses.filter((b) => b.busNumber?.toLowerCase().includes(bTerm));
    }

    if (stopId) {
      buses = buses.filter((b) =>
        b.assignedRoute?.stops?.some((s) => String(s.stop?._id || s.stop) === String(stopId))
      );
    }

    if (search && search.trim()) {
      buses = fuzzyFilterAndRank(buses, search.trim(), (b) => [
        b.busNumber,
        b.registrationNumber,
        b.collegeId?.collegeName,
        b.assignedRoute?.name,
        b.assignedRoute?.code,
        b.assignedRoute?.startingLocation,
        b.assignedRoute?.destination,
        ...(b.assignedRoute?.stops || []).flatMap((s) => [s.stop?.name, s.stop?.area]),
      ]);
    }

    return res.status(200).json({
      success: true,
      count: buses.length,
      buses,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get single bus by ID
 * GET /api/buses/:id
 */
exports.getBusById = async (req, res) => {
  try {
    const isStudent = req.user?.role === 'student';

    const bus = await Bus.findById(req.params.id)
      .populate('collegeId', 'collegeName code location')
      .populate({
        path: 'assignedDriver',
        populate: {
          path: 'user',
          select: isStudent ? 'fullName' : 'fullName email mobileNumber avatar',
        },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      })
      .populate('lastKnownStop');

    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found.' });
    }

    if (req.user?.role === 'admin' && !assertCollegeAccess(req, bus.collegeId?._id || bus.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
    }

    if ((req.user?.role === 'student' || req.user?.role === 'driver') && req.user.collegeId) {
      const busCollege = bus.collegeId?._id || bus.collegeId;
      if (busCollege && String(busCollege) !== String(req.user.collegeId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
      }
    }

    if (bus.assignedRoute?.stops) {
      bus.assignedRoute.stops.sort((a, b) => a.order - b.order);
    }

    const activeTrip = await Trip.findOne({ bus: bus._id, status: { $in: ['in_progress', 'delayed'] } })
      .populate({
        path: 'route',
        populate: { path: 'stops.stop' },
      })
      .populate({
        path: 'driver',
        populate: { path: 'user', select: isStudent ? 'fullName' : 'fullName mobileNumber' },
      });

    let students = [];
    let studentCount = 0;
    if (!isStudent) {
      students = await Student.find({ assignedBus: bus._id })
        .populate('user', 'fullName email mobileNumber')
        .populate('assignedStop');
      studentCount = students.length;
    } else {
      studentCount = await Student.countDocuments({ assignedBus: bus._id });
    }

    return res.status(200).json({
      success: true,
      bus,
      activeTrip,
      studentCount,
      students,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create new bus (College-scoped)
 * POST /api/buses
 */
exports.createBus = async (req, res) => {
  try {
    const {
      busNumber,
      registrationNumber,
      capacity,
      model,
      assignedDriver,
      assignedRoute,
      collegeId: bodyCollegeId,
    } = req.body;

    const targetCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College selection is required.' });
    }

    if (!busNumber || !registrationNumber) {
      return res.status(400).json({
        success: false,
        message: 'Bus number and registration number are required.',
      });
    }

    const college = await College.findById(targetCollegeId);
    if (!college) {
      return res.status(400).json({ success: false, message: 'Invalid college selected.' });
    }

    const normalizedBusNum = busNumber.toUpperCase().trim();
    const normalizedRegNum = registrationNumber.toUpperCase().trim();

    const existing = await Bus.findOne({
      collegeId: college._id,
      busNumber: normalizedBusNum,
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: `Bus ${normalizedBusNum} already exists for ${college.collegeName}.`,
      });
    }

    const bus = new Bus({
      collegeId: college._id,
      busNumber: normalizedBusNum,
      registrationNumber: normalizedRegNum,
      capacity: capacity || 45,
      model: model || 'College Standard Bus',
      assignedDriver: assignedDriver || null,
      assignedRoute: assignedRoute || null,
      status: 'active',
      deviceStatus: 'offline',
    });

    await bus.save();

    if (assignedDriver) {
      await Driver.findByIdAndUpdate(assignedDriver, { assignedBus: bus._id });
    }

    const populated = await Bus.findById(bus._id)
      .populate('collegeId', 'collegeName code')
      .populate({ path: 'assignedDriver', populate: { path: 'user', select: 'fullName' } })
      .populate('assignedRoute', 'name code');

    return res.status(201).json({
      success: true,
      message: 'Bus created successfully.',
      bus: populated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update bus
 * PUT /api/buses/:id
 */
exports.updateBus = async (req, res) => {
  try {
    const { busNumber, registrationNumber, capacity, model, status, assignedDriver, assignedRoute } = req.body;
    const bus = await Bus.findById(req.params.id);

    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found.' });
    }

    if (!assertCollegeAccess(req, bus.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
    }

    if (busNumber) bus.busNumber = busNumber.toUpperCase().trim();
    if (registrationNumber) bus.registrationNumber = registrationNumber.toUpperCase().trim();
    if (capacity !== undefined) bus.capacity = capacity;
    if (model) bus.model = model;
    if (status) bus.status = status;

    if (assignedDriver !== undefined) {
      if (bus.assignedDriver && String(bus.assignedDriver) !== String(assignedDriver)) {
        await Driver.findByIdAndUpdate(bus.assignedDriver, { assignedBus: null });
      }
      bus.assignedDriver = assignedDriver || null;
      if (assignedDriver) {
        await Driver.findByIdAndUpdate(assignedDriver, { assignedBus: bus._id });
      }
    }

    if (assignedRoute !== undefined) {
      bus.assignedRoute = assignedRoute || null;
    }

    await bus.save();

    return res.status(200).json({
      success: true,
      message: 'Bus updated successfully.',
      bus,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete bus
 * DELETE /api/buses/:id
 */
exports.deleteBus = async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.id);
    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found.' });
    }

    if (!assertCollegeAccess(req, bus.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
    }

    const activeTrip = await Trip.findOne({ bus: bus._id, status: { $in: ['in_progress', 'delayed'] } });
    if (activeTrip) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete bus with an active trip in progress.',
      });
    }

    if (bus.assignedDriver) {
      await Driver.findByIdAndUpdate(bus.assignedDriver, { assignedBus: null });
    }

    await Student.updateMany({ assignedBus: bus._id }, { assignedBus: null });
    await Bus.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Bus deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get live location of a bus (with upcoming stops ETAs and direction)
 * GET /api/buses/:id/location
 */
exports.getBusLiveLocation = async (req, res) => {
  try {
    const isStudent = req.user?.role === 'student';
    const requestedDirection = req.query?.direction || null;
    const targetStopId = req.query?.stopId || null;

    const bus = await Bus.findById(req.params.id)
      .select('busNumber registrationNumber status currentLocation deviceStatus assignedDriver assignedRoute collegeId')
      .populate('collegeId', 'collegeName code location latitude longitude')
      .populate({
        path: 'assignedDriver',
        populate: { path: 'user', select: isStudent ? 'fullName' : 'fullName mobileNumber' },
      })
      .populate({
        path: 'assignedRoute',
        populate: { path: 'stops.stop' },
      });

    if (!bus) {
      return res.status(404).json({ success: false, message: 'Bus not found.' });
    }

    if (req.user?.role === 'admin' && !assertCollegeAccess(req, bus.collegeId?._id || bus.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
    }

    if ((req.user?.role === 'student' || req.user?.role === 'driver') && req.user.collegeId) {
      const busCollege = bus.collegeId?._id || bus.collegeId;
      if (busCollege && String(busCollege) !== String(req.user.collegeId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
      }
    }

    const now = new Date();
    const localStartOfDay = getLocalStartOfDay(now);
    const localDateKey = getLocalDateParts(now).dateKey;

    const [activeTrip, todayTrips] = await Promise.all([
      Trip.findOne({
        bus: bus._id,
        status: { $in: ['in_progress', 'delayed'] },
      }).select(
        'status tripType direction serviceDate customStops routeSegments nextStop currentStopIndex delayMinutes delayReason startTime polylineHistory'
      ),
      Trip.find({
        bus: bus._id,
        $or: [
          { serviceDate: localDateKey },
          { startTime: { $gte: localStartOfDay } },
          { createdAt: { $gte: localStartOfDay } },
        ],
      })
        .select('status tripType direction serviceDate startTime endTime currentStopIndex')
        .lean(),
    ]);

    const loc = bus.currentLocation;
    const progress = activeTrip
      ? await computeLiveTripProgress({
          route: bus.assignedRoute?.toObject ? bus.assignedRoute.toObject() : bus.assignedRoute,
          trip: activeTrip,
          latitude: loc?.latitude,
          longitude: loc?.longitude,
          speed: loc?.speed,
          heading: loc?.heading,
          updatedAt: loc?.updatedAt,
          college: bus.collegeId,
          now,
        })
      : {
          gpsStatus: 'offline',
          gpsAgeSeconds: null,
          etaReliable: false,
          etaAvailable: false,
          etaMessage: 'Trip not active',
          trafficAware: false,
          gpsMessage: 'Trip not active',
          direction: null,
          travelDirection: null,
          passedStopIds: [],
          nextStopInfo: null,
          upcomingStops: [],
        };

    const scheduleStatus = bus.assignedRoute
      ? evaluateDailyScheduleStatus({
          route: bus.assignedRoute?.toObject ? bus.assignedRoute.toObject() : bus.assignedRoute,
          todayTrips,
          activeTrip,
          targetStopId,
          direction: requestedDirection,
          now,
        })
      : null;

    const showGpsCoords = Boolean(activeTrip && progress.gpsStatus !== 'offline' && typeof loc?.latitude === 'number');

    return res.status(200).json({
      success: true,
      busId: bus._id,
      college: bus.collegeId,
      busNumber: bus.busNumber,
      registrationNumber: bus.registrationNumber,
      status: bus.status,
      tripStarted: Boolean(activeTrip),
      actualDepartureTime: activeTrip?.startTime || null,
      tripDirection: activeTrip?.direction || progress.travelDirection || null,
      hasLiveGps: showGpsCoords,
      gpsStatus: progress.gpsStatus,
      gpsAgeSeconds: progress.gpsAgeSeconds,
      gpsMessage: progress.gpsMessage,
      etaReliable: Boolean(activeTrip && progress.etaReliable),
      etaAvailable: Boolean(activeTrip && progress.etaAvailable),
      etaMessage: progress.etaMessage || null,
      trafficAware: Boolean(progress.trafficAware),
      passedStopIds: progress.passedStopIds || [],
      customStops: activeTrip?.customStops || [],
      routeSegments: activeTrip?.routeSegments || [],
      deviceStatus: showGpsCoords ? bus.deviceStatus : 'offline',
      location: showGpsCoords ? bus.currentLocation : null,
      direction: showGpsCoords ? progress.direction : null,
      driver: bus.assignedDriver,
      route: bus.assignedRoute,
      trip: activeTrip,
      nextStopInfo: showGpsCoords ? progress.nextStopInfo : null,
      upcomingStops: showGpsCoords ? progress.upcomingStops : [],
      scheduleStatus,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
