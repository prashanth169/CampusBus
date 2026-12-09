const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const BusLocation = require('../models/BusLocation');
const Route = require('../models/Route');
const { determineNextStop, headingToDirection } = require('../services/geoService');
const { createAndSendNotification } = require('../services/notificationService');

let socketIO = null;
exports.setSocketIO = (io) => {
  socketIO = io;
};

/**
 * Start a new trip
 * POST /api/trips/start
 */
exports.startTrip = async (req, res) => {
  try {
    const { busId, tripType = 'morning_pickup' } = req.body;

    // Resolve driver
    let driver;
    if (req.user.role === 'driver') {
      driver = await Driver.findOne({ user: req.user._id }).populate('assignedBus');
    } else {
      // Admin starting a trip
      const bus = await Bus.findById(busId).populate('assignedDriver');
      if (bus && bus.assignedDriver) {
        driver = await Driver.findById(bus.assignedDriver);
      }
    }

    if (!driver) {
      return res.status(400).json({ success: false, message: 'Driver profile required to start trip.' });
    }

    const bus = await Bus.findById(busId || driver.assignedBus?._id || driver.assignedBus).populate('assignedRoute');
    if (!bus) {
      return res.status(400).json({ success: false, message: 'No bus assigned or selected.' });
    }

    if (!bus.assignedRoute) {
      return res.status(400).json({ success: false, message: 'Assigned bus does not have a route configured.' });
    }

    // Check for conflicting active trips
    const existingBusTrip = await Trip.findOne({
      bus: bus._id,
      status: { $in: ['in_progress', 'delayed'] },
    });
    if (existingBusTrip) {
      return res.status(400).json({
        success: false,
        message: 'This bus already has an active trip in progress.',
        activeTrip: existingBusTrip,
      });
    }

    const existingDriverTrip = await Trip.findOne({
      driver: driver._id,
      status: { $in: ['in_progress', 'delayed'] },
    });
    if (existingDriverTrip) {
      return res.status(400).json({
        success: false,
        message: 'Driver is already on an active trip.',
        activeTrip: existingDriverTrip,
      });
    }

    const route = await Route.findById(bus.assignedRoute._id || bus.assignedRoute).populate('stops.stop');

    const firstStop = route?.stops?.[0]?.stop || null;

    const trip = new Trip({
      bus: bus._id,
      driver: driver._id,
      route: route._id,
      tripType,
      startTime: new Date(),
      status: 'in_progress',
      currentStopIndex: 0,
      nextStop: firstStop
        ? {
            stopId: firstStop._id,
            name: firstStop.name,
            etaMinutes: route.stops[0]?.scheduledTimeOffsetMinutes || 5,
            distanceMeters: 1000,
          }
        : { name: 'Starting Point', etaMinutes: 5, distanceMeters: 0 },
    });

    await trip.save();

    // Update Bus
    bus.status = 'on_trip';
    bus.deviceStatus = 'online';
    await bus.save();

    // Update Driver
    driver.currentTrip = trip._id;
    driver.status = 'on_duty';
    await driver.save();

    // Broadcast Socket event
    if (socketIO) {
      socketIO.to(`bus_${bus._id}`).emit('trip_started', {
        tripId: trip._id,
        busId: bus._id,
        busNumber: bus.busNumber,
        route: { name: route.name, code: route.code },
        startTime: trip.startTime,
      });
      socketIO.emit('fleet_update', { busId: bus._id, status: 'on_trip', activeTripId: trip._id });
    }

    // Send notification
    await createAndSendNotification({
      title: `Trip Started: Bus ${bus.busNumber}`,
      message: `Bus ${bus.busNumber} has started its journey on route ${route.name}.`,
      type: 'trip_started',
      priority: 'normal',
      busId: bus._id,
      routeId: route._id,
      channels: { inApp: true, email: false, sms: false },
    });

    return res.status(201).json({
      success: true,
      message: 'Trip started successfully.',
      trip,
      bus,
      route,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update location for an active trip
 * POST /api/trips/:id/location
 */
exports.updateTripLocation = async (req, res) => {
  try {
    const { latitude, longitude, speed = 0, heading = 0, accuracy = 10 } = req.body;
    const tripId = req.params.id;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ success: false, message: 'Latitude and longitude are required.' });
    }

    const trip = await Trip.findById(tripId).populate({
      path: 'route',
      populate: { path: 'stops.stop' },
    });

    if (!trip || !['in_progress', 'delayed'].includes(trip.status)) {
      return res.status(400).json({ success: false, message: 'Active trip not found or already completed.' });
    }

    // Verify authorized driver owns this trip (unless admin/superadmin)
    if (req.user.role === 'driver') {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver || String(driver._id) !== String(trip.driver)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only the assigned driver can share GPS location for this trip.',
        });
      }
    }

    const timestamp = new Date();

    // 1. Save to BusLocation history
    await BusLocation.create({
      trip: trip._id,
      bus: trip.bus,
      driver: trip.driver,
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: Number(speed),
      heading: Number(heading),
      accuracy: Number(accuracy),
      timestamp,
    });

    // 2. Append to trip's lightweight polyline
    trip.polylineHistory.push({
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: Number(speed),
      heading: Number(heading),
      timestamp,
    });

    // Determine upcoming stop & per-stop ETAs
    let upcomingStops = [];
    if (trip.route && trip.route.stops && trip.route.stops.length > 0) {
      const sortedStops = trip.route.stops.slice().sort((a, b) => a.order - b.order);
      const nextStopInfo = determineNextStop(
        Number(latitude),
        Number(longitude),
        sortedStops,
        Number(speed),
        trip.route.legDistances || [],
        trip.route.legDurations || []
      );
      if (nextStopInfo) {
        trip.nextStop = {
          stopId: nextStopInfo.stopId,
          name: nextStopInfo.name,
          etaMinutes: nextStopInfo.etaMinutes,
          distanceMeters: nextStopInfo.distanceMeters,
        };
        trip.currentStopIndex = nextStopInfo.order;
        upcomingStops = nextStopInfo.upcomingStops || [];

        // Auto notification if approaching (<500m)
        if (nextStopInfo.isApproaching && socketIO) {
          socketIO.to(`bus_${trip.bus}`).emit('bus_approaching_stop', {
            busId: trip.bus,
            stopName: nextStopInfo.name,
            distanceMeters: nextStopInfo.distanceMeters,
            etaMinutes: nextStopInfo.etaMinutes,
          });
        }
      }
    }

    await trip.save();

    // 3. Update Bus currentLocation
    await Bus.findByIdAndUpdate(trip.bus, {
      currentLocation: {
        latitude: Number(latitude),
        longitude: Number(longitude),
        speed: Number(speed),
        heading: Number(heading),
        updatedAt: timestamp,
      },
      deviceStatus: 'online',
    });

    const locationPayload = {
      tripId: trip._id,
      busId: trip.bus,
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: Number(speed),
      heading: Number(heading),
      direction: headingToDirection(Number(heading)),
      accuracy: Number(accuracy),
      currentStopIndex: trip.currentStopIndex,
      nextStop: trip.nextStop,
      upcomingStops,
      delayMinutes: trip.delayMinutes,
      status: trip.status,
      timestamp,
    };

    // Broadcast via Socket.IO
    if (socketIO) {
      socketIO.to(`bus_${trip.bus}`).emit('bus_location_update', locationPayload);
      socketIO.to('role_admin').emit('fleet_location_update', locationPayload);
    }

    return res.status(200).json({
      success: true,
      data: locationPayload,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Report trip delay
 * POST /api/trips/:id/delay
 */
exports.reportDelay = async (req, res) => {
  try {
    const { delayMinutes, reason, notifyViaEmail, notifyViaSms } = req.body;
    const trip = await Trip.findById(req.params.id)
      .populate('bus', 'busNumber')
      .populate('route', 'name');

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    trip.delayMinutes = Number(delayMinutes) || 10;
    trip.delayReason = reason || 'Traffic congestion';
    trip.status = 'delayed';
    await trip.save();

    if (socketIO) {
      socketIO.to(`bus_${trip.bus._id}`).emit('trip_delayed', {
        tripId: trip._id,
        busId: trip.bus._id,
        delayMinutes: trip.delayMinutes,
        reason: trip.delayReason,
      });
    }

    await createAndSendNotification({
      title: `Bus ${trip.bus.busNumber} Delayed`,
      message: `Bus ${trip.bus.busNumber} on route ${trip.route?.name} is delayed by approx ${trip.delayMinutes} mins due to ${trip.delayReason}.`,
      type: 'delay',
      priority: 'high',
      busId: trip.bus._id,
      routeId: trip.route?._id,
      channels: { inApp: true, email: !!notifyViaEmail, sms: !!notifyViaSms },
    });

    return res.status(200).json({
      success: true,
      message: 'Trip delay reported successfully.',
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Report emergency / SOS
 * POST /api/trips/:id/emergency
 */
exports.reportEmergency = async (req, res) => {
  try {
    const { message = 'Emergency assistance required immediately!' } = req.body;
    const trip = await Trip.findById(req.params.id)
      .populate('bus', 'busNumber currentLocation')
      .populate('driver')
      .populate('route', 'name');

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    trip.emergencyAlert = {
      active: true,
      message,
      reportedAt: new Date(),
    };
    await trip.save();

    if (socketIO) {
      socketIO.emit('emergency_alert', {
        tripId: trip._id,
        busId: trip.bus._id,
        busNumber: trip.bus.busNumber,
        message,
        location: trip.bus.currentLocation,
        reportedAt: trip.emergencyAlert.reportedAt,
      });
    }

    await createAndSendNotification({
      title: `EMERGENCY ALERT: Bus ${trip.bus.busNumber}`,
      message: `URGENT: ${message} reported on Bus ${trip.bus.busNumber} (${trip.route?.name}).`,
      type: 'emergency',
      priority: 'urgent',
      busId: trip.bus._id,
      routeId: trip.route?._id,
      channels: { inApp: true, email: true, sms: true },
    });

    return res.status(200).json({
      success: true,
      message: 'Emergency alert dispatched to administrators.',
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Complete a trip
 * POST /api/trips/:id/complete
 */
exports.completeTrip = async (req, res) => {
  try {
    const trip = await Trip.findById(req.params.id).populate('bus route');
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    trip.status = 'completed';
    trip.endTime = new Date();
    await trip.save();

    // Free up driver
    await Driver.findByIdAndUpdate(trip.driver, {
      currentTrip: null,
      status: 'available',
    });

    // Free up bus
    await Bus.findByIdAndUpdate(trip.bus._id, {
      status: 'active',
      deviceStatus: 'offline',
    });

    if (socketIO) {
      socketIO.to(`bus_${trip.bus._id}`).emit('trip_completed', {
        tripId: trip._id,
        busId: trip.bus._id,
        endTime: trip.endTime,
      });
      socketIO.emit('fleet_update', { busId: trip.bus._id, status: 'active', activeTripId: null });
    }

    await createAndSendNotification({
      title: `Trip Completed: Bus ${trip.bus.busNumber}`,
      message: `Bus ${trip.bus.busNumber} has safely completed its trip on route ${trip.route?.name}.`,
      type: 'trip_completed',
      priority: 'normal',
      busId: trip.bus._id,
      routeId: trip.route?._id,
      channels: { inApp: true, email: false, sms: false },
    });

    return res.status(200).json({
      success: true,
      message: 'Trip marked as completed.',
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get active trips (for fleet monitoring)
 * GET /api/trips/active
 */
exports.getActiveTrips = async (req, res) => {
  try {
    const trips = await Trip.find({ status: { $in: ['in_progress', 'delayed'] } })
      .populate('bus')
      .populate({
        path: 'driver',
        populate: { path: 'user', select: 'fullName mobileNumber avatar' },
      })
      .populate({
        path: 'route',
        populate: { path: 'stops.stop' },
      })
      .sort({ startTime: -1 });

    return res.status(200).json({
      success: true,
      count: trips.length,
      trips,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get trip history with filters
 * GET /api/trips/history
 */
exports.getTripHistory = async (req, res) => {
  try {
    const { busId, driverId, routeId, status, page = 1, limit = 20 } = req.query;
    const query = {};

    if (busId) query.bus = busId;
    if (driverId) query.driver = driverId;
    if (routeId) query.route = routeId;
    if (status) query.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const total = await Trip.countDocuments(query);

    const trips = await Trip.find(query)
      .populate('bus', 'busNumber registrationNumber')
      .populate({
        path: 'driver',
        populate: { path: 'user', select: 'fullName mobileNumber' },
      })
      .populate('route', 'name code distanceKm')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    return res.status(200).json({
      success: true,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
      trips,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get single trip details with polyline
 * GET /api/trips/:id
 */
exports.getTripById = async (req, res) => {
  try {
    const trip = await Trip.findById(req.params.id)
      .populate('bus')
      .populate({
        path: 'driver',
        populate: { path: 'user', select: 'fullName mobileNumber' },
      })
      .populate({
        path: 'route',
        populate: { path: 'stops.stop' },
      });

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    return res.status(200).json({
      success: true,
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
