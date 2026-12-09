const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const Route = require('../models/Route');
const Student = require('../models/Student');
const Trip = require('../models/Trip');
const { determineNextStop, headingToDirection } = require('../services/geoService');

/**
 * Get all buses (supports search by bus number or route name)
 * GET /api/buses
 */
exports.getAllBuses = async (req, res) => {
  try {
    const { status, search } = req.query;
    const query = {};

    if (status) {
      query.status = status;
    }

    let buses = await Bus.find(query)
      .populate({
        path: 'assignedDriver',
        populate: {
          path: 'user',
          // Protect PII for students: only expose name (and mobile for admins/drivers)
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

    // Ensure route stops are in exact sequence
    buses = buses.map((b) => {
      if (b.assignedRoute && b.assignedRoute.stops) {
        b.assignedRoute.stops = b.assignedRoute.stops.slice().sort((x, y) => x.order - y.order);
      }
      return b;
    });

    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      buses = buses.filter(
        (b) =>
          b.busNumber?.toLowerCase().includes(term) ||
          b.registrationNumber?.toLowerCase().includes(term) ||
          b.assignedRoute?.name?.toLowerCase().includes(term) ||
          b.assignedRoute?.startingLocation?.toLowerCase().includes(term) ||
          b.assignedRoute?.stops?.some((s) => s.stop?.name?.toLowerCase().includes(term))
      );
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
 * Get single bus by ID (with active trip & privacy protection for students)
 * GET /api/buses/:id
 */
exports.getBusById = async (req, res) => {
  try {
    const isStudent = req.user?.role === 'student';

    const bus = await Bus.findById(req.params.id)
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

    if (bus.assignedRoute?.stops) {
      bus.assignedRoute.stops.sort((a, b) => a.order - b.order);
    }

    // Active trip if any
    const activeTrip = await Trip.findOne({ bus: bus._id, status: { $in: ['in_progress', 'delayed'] } })
      .populate({
        path: 'route',
        populate: { path: 'stops.stop' },
      })
      .populate({
        path: 'driver',
        populate: { path: 'user', select: isStudent ? 'fullName' : 'fullName mobileNumber' },
      });

    // Only expose passenger list to admin/superadmin/driver (not students!)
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
 * Create new bus
 * POST /api/buses
 */
exports.createBus = async (req, res) => {
  try {
    const { busNumber, registrationNumber, capacity, model, assignedDriver, assignedRoute } = req.body;

    if (!busNumber || !registrationNumber) {
      return res.status(400).json({
        success: false,
        message: 'Bus number and registration number are required.',
      });
    }

    const existing = await Bus.findOne({
      $or: [
        { busNumber: busNumber.toUpperCase().trim() },
        { registrationNumber: registrationNumber.toUpperCase().trim() },
      ],
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'A bus with this bus number or registration number already exists.',
      });
    }

    const bus = new Bus({
      busNumber: busNumber.toUpperCase().trim(),
      registrationNumber: registrationNumber.toUpperCase().trim(),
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

    return res.status(201).json({
      success: true,
      message: 'Bus created successfully.',
      bus,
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

    const bus = await Bus.findById(req.params.id)
      .select('busNumber registrationNumber status currentLocation deviceStatus assignedDriver assignedRoute')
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

    const activeTrip = await Trip.findOne({
      bus: bus._id,
      status: { $in: ['in_progress', 'delayed'] },
    }).select('status nextStop currentStopIndex delayMinutes delayReason startTime');

    let upcomingStops = [];
    let direction = null;
    const loc = bus.currentLocation;

    if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
      direction = headingToDirection(loc.heading || 0);
      if (bus.assignedRoute?.stops?.length > 0) {
        const sortedStops = bus.assignedRoute.stops.slice().sort((a, b) => a.order - b.order);
        const info = determineNextStop(
          loc.latitude,
          loc.longitude,
          sortedStops,
          loc.speed || 28,
          bus.assignedRoute.legDistances || [],
          bus.assignedRoute.legDurations || []
        );
        if (info) {
          upcomingStops = info.upcomingStops;
        }
      }
    }

    return res.status(200).json({
      success: true,
      busId: bus._id,
      busNumber: bus.busNumber,
      registrationNumber: bus.registrationNumber,
      status: bus.status,
      deviceStatus: bus.deviceStatus,
      location: bus.currentLocation,
      direction,
      driver: bus.assignedDriver,
      route: bus.assignedRoute,
      trip: activeTrip,
      upcomingStops,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
