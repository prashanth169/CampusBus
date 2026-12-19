const mongoose = require('mongoose');
const Trip = require('../models/Trip');
const Bus = require('../models/Bus');
const Driver = require('../models/Driver');
const BusLocation = require('../models/BusLocation');
const Route = require('../models/Route');
const { computeLiveTripProgress } = require('../services/tripProgressHelper');
const { headingToDirection } = require('../services/geoService');
const { generateSegmentDirections } = require('../services/routingService');
const { createAndSendNotification } = require('../services/notificationService');
const { getLocalDateParts, getOrderedRouteSequence } = require('../utils/scheduleUtils');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');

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
    const { busId, tripType, direction, customStops = [] } = req.body;

    let driver;
    if (req.user.role === 'driver') {
      driver = await Driver.findOne({ user: req.user._id }).populate('assignedBus');
    } else {
      const busCheck = await Bus.findById(busId).populate('assignedDriver');
      if (busCheck && !assertCollegeAccess(req, busCheck.collegeId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
      }
      if (busCheck && busCheck.assignedDriver) {
        driver = await Driver.findById(busCheck.assignedDriver);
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

    const route = await Route.findById(bus.assignedRoute._id || bus.assignedRoute)
      .populate('collegeId', 'collegeName code latitude longitude')
      .populate('stops.stop');

    const resolvedDirection =
      direction === 'college_to_stops' || direction === 'stops_to_college'
        ? direction
        : tripType === 'evening_drop'
        ? 'college_to_stops'
        : 'stops_to_college';

    const resolvedTripType =
      tripType === 'morning_pickup' || tripType === 'evening_drop' || tripType === 'special'
        ? tripType
        : resolvedDirection === 'college_to_stops'
        ? 'evening_drop'
        : 'morning_pickup';

    const seq = getOrderedRouteSequence(route.toObject ? route.toObject() : route, resolvedDirection);

    const normalizedCustomStops =
      Array.isArray(customStops) && customStops.length >= 2
        ? customStops.map((s, idx) => ({
            stop: s.stop || s.stopId || null,
            name: s.name || `Stop ${idx + 1}`,
            area: s.area || '',
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            order: idx + 1,
            isIntermediate: Boolean(s.isIntermediate),
          }))
        : seq.stops.map((s, idx) => ({
            stop: s.stop?._id || null,
            name: s.stop?.name || `Stop ${idx + 1}`,
            area: s.stop?.area || '',
            latitude: Number(s.stop?.latitude),
            longitude: Number(s.stop?.longitude),
            order: idx + 1,
            isIntermediate: false,
          }));

    const firstStop = normalizedCustomStops[0] || null;
    const routeSegments = await generateSegmentDirections({ stops: normalizedCustomStops });
    const now = new Date();
    const serviceDate = getLocalDateParts(now).dateKey;
    const collegeId = bus.collegeId || driver.collegeId || route?.collegeId?._id || route?.collegeId || null;

    const trip = new Trip({
      collegeId,
      bus: bus._id,
      driver: driver._id,
      route: route._id,
      tripType: resolvedTripType,
      direction: resolvedDirection,
      serviceDate,
      customStops: normalizedCustomStops,
      routeSegments,
      startTime: now,
      status: 'in_progress',
      currentStopIndex: 0,
      nextStop: firstStop
        ? {
            stopId: mongoose.Types.ObjectId.isValid(String(firstStop.stop || '')) ? firstStop.stop : null,
            name: firstStop.name,
            etaMinutes: null,
            distanceMeters: null,
          }
        : { name: 'Starting Point', etaMinutes: null, distanceMeters: null },
    });

    await trip.save();

    bus.status = 'on_trip';
    bus.deviceStatus = 'online';
    await bus.save();

    driver.currentTrip = trip._id;
    driver.status = 'on_duty';
    await driver.save();

    if (socketIO) {
      socketIO.to(`bus_${bus._id}`).emit('trip_started', {
        tripId: trip._id,
        busId: bus._id,
        collegeId,
        busNumber: bus.busNumber,
        direction: resolvedDirection,
        tripType: resolvedTripType,
        serviceDate,
        customStops: normalizedCustomStops,
        routeSegments,
        route: { name: route.name, code: route.code },
        startTime: trip.startTime,
      });
      socketIO.emit('fleet_update', {
        busId: bus._id,
        collegeId,
        status: 'on_trip',
        activeTripId: trip._id,
        direction: resolvedDirection,
      });
    }

    await createAndSendNotification({
      collegeId,
      title: `Trip Started: Bus ${bus.busNumber}`,
      message: `Bus ${bus.busNumber} started (${resolvedDirection === 'college_to_stops' ? 'College → End Stop' : 'End Stop → College'}) on ${route.name}.`,
      type: 'trip_started',
      priority: 'normal',
      busId: bus._id,
      routeId: route._id,
      dedupKey: `trip_started_${trip._id}`,
      channels: { inApp: true, push: true, email: false, sms: false },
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
      populate: [
        { path: 'stops.stop' },
        { path: 'collegeId', select: 'collegeName code latitude longitude' },
      ],
    });

    if (!trip || !['in_progress', 'delayed'].includes(trip.status)) {
      return res.status(400).json({ success: false, message: 'Active trip not found or already completed.' });
    }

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

    trip.polylineHistory.push({
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: Number(speed),
      heading: Number(heading),
      timestamp,
    });

    let upcomingStops = [];
    let progress = null;
    if (trip.route && trip.route.stops && trip.route.stops.length > 0) {
      progress = await computeLiveTripProgress({
        route: trip.route.toObject ? trip.route.toObject() : trip.route,
        trip,
        latitude: Number(latitude),
        longitude: Number(longitude),
        heading: Number(heading),
        updatedAt: timestamp,
        now: timestamp,
      });

      const nextStopInfo = progress.nextStopInfo;
      if (nextStopInfo) {
        trip.nextStop = {
          stopId: mongoose.Types.ObjectId.isValid(String(nextStopInfo.stopId || ''))
            ? nextStopInfo.stopId
            : null,
          name: nextStopInfo.name,
          etaMinutes: nextStopInfo.etaMinutes ?? null,
          distanceMeters: nextStopInfo.distanceMeters ?? null,
        };
        trip.currentStopIndex = nextStopInfo.order;
        upcomingStops = progress.upcomingStops || [];

        if (nextStopInfo.isApproaching) {
          if (socketIO) {
            socketIO.to(`bus_${trip.bus}`).emit('bus_approaching_stop', {
              busId: trip.bus,
              stopName: nextStopInfo.name,
              distanceMeters: nextStopInfo.distanceMeters,
              etaMinutes: nextStopInfo.etaMinutes,
            });
          }
          await createAndSendNotification({
            collegeId: trip.collegeId || null,
            title: `Bus Approaching ${nextStopInfo.name}`,
            message: `Your bus is approaching ${nextStopInfo.name}.${nextStopInfo.etaMinutes !== null ? ` ETA ~${nextStopInfo.etaMinutes} min.` : ''}`,
            type: 'approaching_stop',
            priority: 'high',
            busId: trip.bus,
            routeId: trip.route?._id || trip.route,
            dedupKey: `approaching_${trip._id}_${nextStopInfo.stopId || nextStopInfo.name}`,
            dedupTtlMs: 300000,
            channels: { inApp: false, push: true, email: false, sms: false },
          });
        }
      }
    }

    await trip.save();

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
      collegeId: trip.collegeId || null,
      latitude: Number(latitude),
      longitude: Number(longitude),
      speed: Number(speed),
      heading: Number(heading),
      direction: progress?.direction || headingToDirection(Number(heading)),
      accuracy: Number(accuracy),
      travelDirection: progress?.travelDirection || trip.direction,
      currentStopIndex: trip.currentStopIndex,
      nextStop: trip.nextStop,
      upcomingStops,
      passedStopIds: progress?.passedStopIds || [],
      gpsStatus: progress?.gpsStatus || 'live',
      etaAvailable: Boolean(progress?.etaAvailable),
      etaMessage: progress?.etaMessage || '',
      etaReliable: progress?.etaReliable !== false,
      delayMinutes: trip.delayMinutes,
      status: trip.status,
      timestamp,
    };

    if (socketIO) {
      socketIO.to(`bus_${trip.bus}`).emit('bus_location_update', locationPayload);
      socketIO.to('role_admin').emit('fleet_location_update', locationPayload);
      socketIO.to('role_superadmin').emit('fleet_location_update', locationPayload);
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
      .populate('bus', 'busNumber collegeId')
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
      collegeId: trip.collegeId || trip.bus?.collegeId || null,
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
      .populate('bus', 'busNumber currentLocation collegeId')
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

    const collegeId = trip.collegeId || trip.bus?.collegeId || null;

    if (socketIO) {
      socketIO.emit('emergency_alert', {
        tripId: trip._id,
        busId: trip.bus._id,
        collegeId,
        busNumber: trip.bus.busNumber,
        message,
        location: trip.bus.currentLocation,
        reportedAt: trip.emergencyAlert.reportedAt,
      });
    }

    await createAndSendNotification({
      collegeId,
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

    if (req.user.role === 'admin' && !assertCollegeAccess(req, trip.collegeId || trip.bus?.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Trip belongs to another college.' });
    }

    trip.status = 'completed';
    trip.endTime = new Date();
    await trip.save();

    await Driver.findByIdAndUpdate(trip.driver, {
      currentTrip: null,
      status: 'available',
    });

    await Bus.findByIdAndUpdate(trip.bus._id, {
      status: 'active',
      deviceStatus: 'offline',
    });

    const collegeId = trip.collegeId || trip.bus?.collegeId || null;

    if (socketIO) {
      socketIO.to(`bus_${trip.bus._id}`).emit('trip_completed', {
        tripId: trip._id,
        busId: trip.bus._id,
        endTime: trip.endTime,
      });
      socketIO.emit('fleet_update', { busId: trip.bus._id, collegeId, status: 'active', activeTripId: null });
    }

    await createAndSendNotification({
      collegeId,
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
 * Task 8: Driver updates intermediate stops on an active trip (strictly authorized to assigned driver/admin)
 * PUT /api/trips/:id/stops
 */
exports.updateTripIntermediateStops = async (req, res) => {
  try {
    const { customStops } = req.body;
    if (!Array.isArray(customStops) || customStops.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'At least 2 ordered stops (starting point to destination) are required.',
      });
    }

    const trip = await Trip.findById(req.params.id).populate('bus route');
    if (!trip || !['in_progress', 'delayed', 'scheduled'].includes(trip.status)) {
      return res.status(404).json({ success: false, message: 'Modifiable trip not found.' });
    }

    if (req.user.role === 'driver') {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver || String(driver._id) !== String(trip.driver)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only the driver assigned to this trip can modify its stops.',
        });
      }
    } else if (req.user.role === 'admin' && !assertCollegeAccess(req, trip.collegeId || trip.bus?.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Trip belongs to another college.' });
    }

    const sanitizedStops = customStops.map((s, idx) => ({
      stop: s.stop || s.stopId || null,
      name: String(s.name || `Stop ${idx + 1}`).trim(),
      area: String(s.area || '').trim(),
      latitude: Number(s.latitude),
      longitude: Number(s.longitude),
      order: idx + 1,
      isIntermediate: Boolean(s.isIntermediate),
    }));

    if (sanitizedStops.some((s) => !Number.isFinite(s.latitude) || !Number.isFinite(s.longitude))) {
      return res.status(400).json({ success: false, message: 'Every stop must have valid coordinates.' });
    }

    const routeSegments = await generateSegmentDirections({ stops: sanitizedStops });
    trip.customStops = sanitizedStops;
    trip.routeSegments = routeSegments;

    let liveProgress = null;
    const busLoc = trip.bus?.currentLocation;
    if (trip.status !== 'scheduled' && busLoc && typeof busLoc.latitude === 'number') {
      liveProgress = await computeLiveTripProgress({
        route: trip.route?.toObject ? trip.route.toObject() : trip.route,
        trip,
        latitude: busLoc.latitude,
        longitude: busLoc.longitude,
        heading: busLoc.heading || 0,
        updatedAt: busLoc.updatedAt || new Date(),
        now: new Date(),
      });
      if (liveProgress?.nextStopInfo) {
        trip.nextStop = {
          stopId: mongoose.Types.ObjectId.isValid(String(liveProgress.nextStopInfo.stopId || ''))
            ? liveProgress.nextStopInfo.stopId
            : null,
          name: liveProgress.nextStopInfo.name,
          etaMinutes: liveProgress.nextStopInfo.etaMinutes ?? null,
          distanceMeters: liveProgress.nextStopInfo.distanceMeters ?? null,
        };
        trip.currentStopIndex = liveProgress.nextStopInfo.order;
      }
    }

    await trip.save();

    if (socketIO) {
      socketIO.to(`bus_${trip.bus._id || trip.bus}`).emit('trip_route_updated', {
        tripId: trip._id,
        busId: trip.bus._id || trip.bus,
        direction: trip.direction,
        customStops: sanitizedStops,
        routeSegments,
        nextStop: trip.nextStop,
        upcomingStops: liveProgress?.upcomingStops || [],
        etaAvailable: Boolean(liveProgress?.etaAvailable),
        etaMessage: liveProgress?.etaMessage || '',
      });
    }

    await createAndSendNotification({
      collegeId: trip.collegeId || trip.bus?.collegeId || null,
      title: `Route Stops Updated: Bus ${trip.bus?.busNumber || ''}`,
      message: `Updated stop sequence (${sanitizedStops.length} stops) with intermediate stops for active trip.`,
      type: 'route_change',
      priority: 'high',
      busId: trip.bus._id || trip.bus,
      routeId: trip.route?._id || trip.route,
      dedupKey: `route_change_${trip._id}_${sanitizedStops.length}`,
      channels: { inApp: true, push: true, email: false, sms: false },
    });

    return res.status(200).json({
      success: true,
      message: 'Intermediate stops and segment directions saved and shared.',
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Cancel an active trip cleanly
 * POST /api/trips/:id/cancel
 */
exports.cancelTrip = async (req, res) => {
  try {
    const { reason = 'Trip cancelled by driver / administrator' } = req.body || {};
    const trip = await Trip.findById(req.params.id).populate('bus route');
    if (!trip) {
      return res.status(404).json({ success: false, message: 'Trip not found.' });
    }

    if (req.user.role === 'driver') {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver || String(driver._id) !== String(trip.driver)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Only assigned driver can cancel this trip.' });
      }
    } else if (req.user.role === 'admin' && !assertCollegeAccess(req, trip.collegeId || trip.bus?.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Trip belongs to another college.' });
    }

    trip.status = 'cancelled';
    trip.delayReason = reason;
    trip.endTime = new Date();
    await trip.save();

    await Driver.findByIdAndUpdate(trip.driver, { currentTrip: null, status: 'available' });
    await Bus.findByIdAndUpdate(trip.bus._id, { status: 'active', deviceStatus: 'offline' });

    const collegeId = trip.collegeId || trip.bus?.collegeId || null;
    if (socketIO) {
      socketIO.to(`bus_${trip.bus._id}`).emit('trip_completed', {
        tripId: trip._id,
        busId: trip.bus._id,
        status: 'cancelled',
        reason,
      });
    }

    await createAndSendNotification({
      collegeId,
      title: `Trip Cancelled: Bus ${trip.bus.busNumber}`,
      message: `${reason} (${trip.route?.name || ''})`,
      type: 'trip_cancelled',
      priority: 'urgent',
      busId: trip.bus._id,
      routeId: trip.route?._id,
      dedupKey: `trip_cancelled_${trip._id}`,
      channels: { inApp: true, push: true, email: false, sms: false },
    });

    return res.status(200).json({ success: true, message: 'Trip cancelled.', trip });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get active trips (college-scoped for admins)
 * GET /api/trips/active
 */
exports.getActiveTrips = async (req, res) => {
  try {
    const scopeCollegeId = resolveAdminCollegeScope(req, req.query.collegeId);
    const query = { status: { $in: ['in_progress', 'delayed'] } };

    if (req.user?.role === 'driver') {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver) {
        return res.status(200).json({ success: true, total: 0, page: 1, totalPages: 1, trips: [] });
      }
      query.driver = driver._id;
    } else if (req.user?.role === 'admin') {
      if (!scopeCollegeId) {
        return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
      }
      query.collegeId = scopeCollegeId;
    } else if (scopeCollegeId) {
      query.collegeId = scopeCollegeId;
    }

    const trips = await Trip.find(query)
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
 * Get trip history with filters (college-scoped for admins)
 * GET /api/trips/history
 */
exports.getTripHistory = async (req, res) => {
  try {
    const { busId, driverId, routeId, status, page = 1, limit = 20, collegeId: qCollegeId } = req.query;
    const scopeCollegeId = resolveAdminCollegeScope(req, qCollegeId);
    const query = {};

    if (req.user?.role === 'driver') {
      const driver = await Driver.findOne({ user: req.user._id });
      if (!driver) {
        return res.status(200).json({ success: true, total: 0, page: 1, totalPages: 1, trips: [] });
      }
      query.driver = driver._id;
    } else if (req.user?.role === 'admin') {
      if (!scopeCollegeId) {
        return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
      }
      query.collegeId = scopeCollegeId;
    } else if (scopeCollegeId) {
      query.collegeId = scopeCollegeId;
    }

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

    if (req.user?.role === 'admin' && !assertCollegeAccess(req, trip.collegeId || trip.bus?.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Trip belongs to another college.' });
    }

    return res.status(200).json({
      success: true,
      trip,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
