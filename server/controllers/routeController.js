const Route = require('../models/Route');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Student = require('../models/Student');
const { calculateRoadRoute } = require('../services/routingService');

/**
 * Get all routes with optional comprehensive search (busNumber, start, stop, destination, area)
 * GET /api/routes?q=...
 */
exports.getAllRoutes = async (req, res) => {
  try {
    const { q, busNumber, stop: stopQuery, area } = req.query;

    let routes = await Route.find()
      .populate('stops.stop')
      .lean();

    // Sort routes naturally by bus number (BUS 11, BUS 12, ..., BUS 15, BUS 15A, BUS 16, ..., BUS 20)
    routes.sort((a, b) => {
      const codeA = (a.busNumber || a.code || a.name).replace(/BUS\s*/i, '');
      const codeB = (b.busNumber || b.code || b.name).replace(/BUS\s*/i, '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    });

    // Ensure stops are sorted in exact sequence order
    routes = routes.map((r) => ({
      ...r,
      stops: (r.stops || []).slice().sort((a, b) => a.order - b.order),
    }));

    // General query search across bus number, route name, starting point, destination, stops, and areas
    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      routes = routes.filter((r) => {
        const matchesHeader =
          (r.busNumber && r.busNumber.toLowerCase().includes(term)) ||
          (r.code && r.code.toLowerCase().includes(term)) ||
          (r.name && r.name.toLowerCase().includes(term)) ||
          (r.startingLocation && r.startingLocation.toLowerCase().includes(term)) ||
          (r.destination && r.destination.toLowerCase().includes(term)) ||
          (r.description && r.description.toLowerCase().includes(term));

        const matchesStop = (r.stops || []).some((s) => {
          const st = s.stop;
          if (!st) return false;
          return (
            (st.name && st.name.toLowerCase().includes(term)) ||
            (st.area && st.area.toLowerCase().includes(term)) ||
            (st.address && st.address.toLowerCase().includes(term)) ||
            (st.landmark && st.landmark.toLowerCase().includes(term))
          );
        });

        return matchesHeader || matchesStop;
      });
    }

    if (busNumber && busNumber.trim()) {
      const bTerm = busNumber.trim().toLowerCase();
      routes = routes.filter(
        (r) =>
          (r.busNumber && r.busNumber.toLowerCase().includes(bTerm)) ||
          (r.code && r.code.toLowerCase().includes(bTerm))
      );
    }

    if (stopQuery && stopQuery.trim()) {
      const sTerm = stopQuery.trim().toLowerCase();
      routes = routes.filter((r) =>
        (r.stops || []).some((s) => s.stop?.name?.toLowerCase().includes(sTerm))
      );
    }

    if (area && area.trim()) {
      const aTerm = area.trim().toLowerCase();
      routes = routes.filter(
        (r) =>
          r.startingLocation?.toLowerCase().includes(aTerm) ||
          (r.stops || []).some(
            (s) =>
              s.stop?.area?.toLowerCase().includes(aTerm) ||
              s.stop?.name?.toLowerCase().includes(aTerm)
          )
      );
    }

    return res.status(200).json({
      success: true,
      count: routes.length,
      routes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get single route
 * GET /api/routes/:id
 */
exports.getRouteById = async (req, res) => {
  try {
    const route = await Route.findById(req.params.id).populate('stops.stop');
    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found.' });
    }

    route.stops.sort((a, b) => a.order - b.order);

    const assignedBuses = await Bus.find({ assignedRoute: route._id })
      .populate({ path: 'assignedDriver', populate: { path: 'user', select: 'fullName mobileNumber' } });

    const studentCount = await Student.countDocuments({ assignedRoute: route._id });

    return res.status(200).json({
      success: true,
      route,
      assignedBuses,
      studentCount,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create route with road-based driving path calculation
 * POST /api/routes
 */
exports.createRoute = async (req, res) => {
  try {
    const {
      name,
      code,
      busNumber,
      academicYear,
      startingLocation,
      destination,
      morningPickupTime,
      eveningDepartureTime,
      color,
      description,
      startPoint,
      endPoint,
      stops = [],
    } = req.body;

    if (!name || !code) {
      return res.status(400).json({
        success: false,
        message: 'Route name and code are required.',
      });
    }

    const existing = await Route.findOne({
      $or: [{ code: code.toUpperCase().trim() }, { name: name.trim() }],
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'A route with this code or name already exists.',
      });
    }

    // Resolve ordered stop coordinates for road calculation
    const orderedStopsInput = stops.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
    const stopIds = orderedStopsInput.map((s) => s.stop);
    const stopDocs = await Stop.find({ _id: { $in: stopIds } });
    const stopMap = new Map(stopDocs.map((d) => [String(d._id), d]));
    const orderedWaypoints = orderedStopsInput.map((s) => stopMap.get(String(s.stop))).filter(Boolean);

    const resolvedStartPoint =
      startPoint ||
      (orderedWaypoints[0]
        ? {
            name: startingLocation || orderedWaypoints[0].name,
            latitude: orderedWaypoints[0].latitude,
            longitude: orderedWaypoints[0].longitude,
            address: orderedWaypoints[0].address,
          }
        : { name: startingLocation || 'Hyderabad', latitude: 17.385, longitude: 78.4867 });

    const resolvedEndPoint =
      endPoint ||
      (orderedWaypoints[orderedWaypoints.length - 1]
        ? {
            name: destination || orderedWaypoints[orderedWaypoints.length - 1].name,
            latitude: orderedWaypoints[orderedWaypoints.length - 1].latitude,
            longitude: orderedWaypoints[orderedWaypoints.length - 1].longitude,
            address: orderedWaypoints[orderedWaypoints.length - 1].address,
          }
        : {
            name: 'Vasavi College of Engineering (VCE)',
            latitude: 17.3806,
            longitude: 78.3826,
          });

    let roadGeometry = [];
    let legDistances = [];
    let legDurations = [];
    let distanceKm = 0;
    let estimatedDurationMinutes = 0;
    let routingStatus = 'ok';
    let routingError = '';

    if (orderedWaypoints.length >= 2) {
      const calc = await calculateRoadRoute(orderedWaypoints);
      if (calc.success) {
        roadGeometry = calc.roadGeometry;
        legDistances = calc.legDistances;
        legDurations = calc.legDurations;
        distanceKm = calc.distanceKm;
        estimatedDurationMinutes = calc.estimatedDurationMinutes;
      } else {
        routingStatus = 'error';
        routingError = calc.error;
      }
    }

    const route = new Route({
      academicYear: academicYear || '2026–27',
      busNumber: (busNumber || code).toUpperCase().trim(),
      name: name.trim(),
      code: code.toUpperCase().trim(),
      startingLocation: startingLocation || resolvedStartPoint.name,
      destination: destination || 'Vasavi College of Engineering (VCE), Ibrahimbagh, Hyderabad',
      morningPickupTime: morningPickupTime || '8:00 AM',
      eveningDepartureTime: eveningDepartureTime || '4:35 PM',
      color: color || '#2563EB',
      description: description || '',
      startPoint: resolvedStartPoint,
      endPoint: resolvedEndPoint,
      stops: orderedStopsInput,
      roadGeometry,
      legDistances,
      legDurations,
      routingStatus,
      routingError,
      distanceKm,
      estimatedDurationMinutes,
    });

    await route.save();
    await route.populate('stops.stop');

    return res.status(201).json({
      success: true,
      message:
        routingStatus === 'ok'
          ? 'Route created and mapped along Hyderabad roads.'
          : `Route saved, but road routing failed: ${routingError}`,
      route,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update route and automatically recalculate road geometry when stops change
 * PUT /api/routes/:id
 */
exports.updateRoute = async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found.' });
    }

    const {
      name,
      code,
      busNumber,
      academicYear,
      startingLocation,
      destination,
      morningPickupTime,
      eveningDepartureTime,
      color,
      description,
      startPoint,
      endPoint,
      stops,
      active,
    } = req.body;

    if (name) route.name = name.trim();
    if (code) route.code = code.toUpperCase().trim();
    if (busNumber) route.busNumber = busNumber.toUpperCase().trim();
    if (academicYear) route.academicYear = academicYear;
    if (startingLocation !== undefined) route.startingLocation = startingLocation;
    if (destination !== undefined) route.destination = destination;
    if (morningPickupTime !== undefined) route.morningPickupTime = morningPickupTime;
    if (eveningDepartureTime !== undefined) route.eveningDepartureTime = eveningDepartureTime;
    if (color) route.color = color;
    if (description !== undefined) route.description = description;
    if (startPoint) route.startPoint = startPoint;
    if (endPoint) route.endPoint = endPoint;
    if (active !== undefined) route.active = active;

    if (stops) {
      const orderedStopsInput = stops.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
      route.stops = orderedStopsInput;

      const stopIds = orderedStopsInput.map((s) => s.stop?._id || s.stop);
      const stopDocs = await Stop.find({ _id: { $in: stopIds } });
      const stopMap = new Map(stopDocs.map((d) => [String(d._id), d]));
      const orderedWaypoints = orderedStopsInput
        .map((s) => stopMap.get(String(s.stop?._id || s.stop)))
        .filter(Boolean);

      if (orderedWaypoints.length >= 2) {
        const calc = await calculateRoadRoute(orderedWaypoints);
        if (calc.success) {
          route.roadGeometry = calc.roadGeometry;
          route.distanceKm = calc.distanceKm;
          route.estimatedDurationMinutes = calc.estimatedDurationMinutes;
          route.legDistances = calc.legDistances;
          route.legDurations = calc.legDurations;
          route.routingStatus = 'ok';
          route.routingError = '';
        } else {
          route.roadGeometry = [];
          route.routingStatus = 'error';
          route.routingError = calc.error;
        }
      } else {
        route.roadGeometry = [];
      }
    }

    await route.save();
    await route.populate('stops.stop');

    return res.status(200).json({
      success: true,
      message:
        route.routingStatus === 'ok'
          ? 'Route updated and road path recalculated.'
          : `Route saved, but road routing failed: ${route.routingError}`,
      route,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Force recalculate road route for a given route ID
 * POST /api/routes/:id/recalculate
 */
exports.recalculateRoadRoute = async (req, res) => {
  try {
    const route = await Route.findById(req.params.id).populate('stops.stop');
    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found.' });
    }

    const orderedWaypoints = (route.stops || [])
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => s.stop)
      .filter(Boolean);

    const calc = await calculateRoadRoute(orderedWaypoints);
    if (calc.success) {
      route.roadGeometry = calc.roadGeometry;
      route.distanceKm = calc.distanceKm;
      route.estimatedDurationMinutes = calc.estimatedDurationMinutes;
      route.legDistances = calc.legDistances;
      route.legDurations = calc.legDurations;
      route.routingStatus = 'ok';
      route.routingError = '';
      await route.save();

      return res.status(200).json({
        success: true,
        message: 'Road path recalculated successfully.',
        route,
      });
    } else {
      route.roadGeometry = [];
      route.routingStatus = 'error';
      route.routingError = calc.error;
      await route.save();

      return res.status(422).json({
        success: false,
        message: calc.error,
        route,
      });
    }
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Preview road path for arbitrary stop IDs before saving
 * POST /api/routes/preview-road
 */
exports.previewRoadPath = async (req, res) => {
  try {
    const { stopIds = [] } = req.body;
    if (!Array.isArray(stopIds) || stopIds.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Select at least 2 stops to calculate road route.',
      });
    }

    const stopDocs = await Stop.find({ _id: { $in: stopIds } });
    const stopMap = new Map(stopDocs.map((d) => [String(d._id), d]));
    const orderedWaypoints = stopIds.map((id) => stopMap.get(String(id))).filter(Boolean);

    const calc = await calculateRoadRoute(orderedWaypoints);
    if (!calc.success) {
      return res.status(422).json({
        success: false,
        message: calc.error,
      });
    }

    return res.status(200).json({
      success: true,
      roadGeometry: calc.roadGeometry,
      distanceKm: calc.distanceKm,
      estimatedDurationMinutes: calc.estimatedDurationMinutes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete route
 * DELETE /api/routes/:id
 */
exports.deleteRoute = async (req, res) => {
  try {
    const route = await Route.findById(req.params.id);
    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found.' });
    }

    await Bus.updateMany({ assignedRoute: route._id }, { assignedRoute: null });
    await Student.updateMany({ assignedRoute: route._id }, { assignedRoute: null });
    await Route.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Route deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
