const Route = require('../models/Route');
const RouteStop = require('../models/RouteStop');
const Stop = require('../models/Stop');
const Bus = require('../models/Bus');
const Student = require('../models/Student');
const College = require('../models/College');
const { calculateRoadRoute, alignStopsToMainRoadAndDirections } = require('../services/routingService');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');

async function buildBidirectionalRoutePaths(orderedWaypoints, forceRealignStops = false) {
  const plainPoints = orderedWaypoints.map((w) => (typeof w.toObject === 'function' ? w.toObject() : w));
  const alignedList = await alignStopsToMainRoadAndDirections(plainPoints);
  const alignedMap = new Map(alignedList.filter((a) => a.stopId).map((a) => [String(a.stopId), a]));

  // Persist directional & snapped metadata onto Stop records when missing or explicitly requested
  for (let i = 0; i < orderedWaypoints.length; i += 1) {
    const wp = orderedWaypoints[i];
    const aligned = alignedList[i];
    if (!wp || !aligned || !wp._id) continue;

    const shouldUpdateStop =
      forceRealignStops ||
      !wp.onwardCoordinates?.latitude ||
      !wp.returnCoordinates?.latitude;

    if (shouldUpdateStop && typeof wp.save === 'function') {
      if (!wp.originalCoordinates?.latitude) {
        wp.originalCoordinates = aligned.originalCoordinates;
      }
      wp.onwardCoordinates = aligned.onwardCoordinates;
      wp.returnCoordinates = aligned.returnCoordinates;
      if (aligned.bearing !== null && wp.bearing === null) {
        wp.bearing = aligned.bearing;
      }
      if (aligned.needsManualReview) {
        wp.needsManualReview = true;
        wp.reviewReason = aligned.reviewReason;
      }
      await wp.save().catch(() => {});
    }
  }

  const enrichedWaypoints = plainPoints.map((w, idx) => {
    const aligned = alignedList[idx];
    if (!aligned) return w;
    return {
      ...w,
      onwardCoordinates: w.onwardCoordinates?.latitude ? w.onwardCoordinates : aligned.onwardCoordinates,
      returnCoordinates: w.returnCoordinates?.latitude ? w.returnCoordinates : aligned.returnCoordinates,
      bearing: Number.isFinite(w.bearing) ? w.bearing : aligned.bearing,
    };
  });

  const onwardCalc = await calculateRoadRoute(enrichedWaypoints, { direction: 'onward' });
  const returnCalc = await calculateRoadRoute(enrichedWaypoints.slice().reverse(), { direction: 'return' });

  return { onwardCalc, returnCalc, alignedList, alignedMap };
}

async function syncRouteStops(routeId, collegeId, stopsPayload, alignedMap = new Map()) {
  await RouteStop.deleteMany({ route: routeId });
  if (!Array.isArray(stopsPayload) || stopsPayload.length === 0) return;

  const docs = stopsPayload.map((item, idx) => {
    const stopIdStr = String(item.stop?._id || item.stop);
    const aligned = alignedMap.get(stopIdStr);
    return {
      route: routeId,
      stop: item.stop?._id || item.stop,
      collegeId: collegeId || null,
      order: item.order || idx + 1,
      direction: 'both',
      effectiveLatitude: aligned?.onwardCoordinates?.latitude || null,
      effectiveLongitude: aligned?.onwardCoordinates?.longitude || null,
      roadSegmentId: aligned?.onwardCoordinates?.roadSegmentId || '',
      roadName: aligned?.onwardCoordinates?.roadName || '',
      snapped: Boolean(aligned?.onwardCoordinates?.snapped),
      scheduledTimeOffsetMinutes: item.scheduledTimeOffsetMinutes || 0,
    };
  });
  await RouteStop.insertMany(docs);
}

/**
 * Get all routes (admins scoped to their college; students/superadmins can filter by collegeId)
 * GET /api/routes?q=...&collegeId=...
 */
exports.getAllRoutes = async (req, res) => {
  try {
    const { q, busNumber, stop: stopQuery, area, collegeId: qCollegeId } = req.query;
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
          message: 'Access denied: You can only view routes belonging to your college.',
        });
      }
      query.collegeId = userCollegeId;
    } else if (qCollegeId) {
      query.collegeId = qCollegeId;
    }

    let routes = await Route.find(query)
      .populate('collegeId', 'collegeName code location')
      .populate('stops.stop')
      .lean();

    routes.sort((a, b) => {
      const codeA = (a.busNumber || a.code || a.name || '').replace(/BUS\s*/i, '');
      const codeB = (b.busNumber || b.code || b.name || '').replace(/BUS\s*/i, '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    });

    routes = routes.map((r) => ({
      ...r,
      stops: (r.stops || []).slice().sort((a, b) => a.order - b.order),
    }));

    if (q && q.trim()) {
      const term = q.trim().toLowerCase();
      routes = routes.filter((r) => {
        const matchesHeader =
          (r.busNumber && r.busNumber.toLowerCase().includes(term)) ||
          (r.code && r.code.toLowerCase().includes(term)) ||
          (r.name && r.name.toLowerCase().includes(term)) ||
          (r.collegeId?.collegeName && r.collegeId.collegeName.toLowerCase().includes(term)) ||
          (r.startingLocation && r.startingLocation.toLowerCase().includes(term)) ||
          (r.destination && r.destination.toLowerCase().includes(term)) ||
          (r.description && r.description.toLowerCase().includes(term));

        const matchesStop = (r.stops || []).some((s) => {
          const st = s.stop || s;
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
        (r.stops || []).some((s) => (s.stop?.name || s.name || '').toLowerCase().includes(sTerm))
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
              (s.stop?.name || s.name || '').toLowerCase().includes(aTerm)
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
    const route = await Route.findById(req.params.id)
      .populate('collegeId', 'collegeName code location')
      .populate('stops.stop');
    if (!route) {
      return res.status(404).json({ success: false, message: 'Route not found.' });
    }

    if (req.user?.role === 'admin' && !assertCollegeAccess(req, route.collegeId?._id || route.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
    }

    if ((req.user?.role === 'student' || req.user?.role === 'driver') && req.user.collegeId) {
      const routeCollege = route.collegeId?._id || route.collegeId;
      if (routeCollege && String(routeCollege) !== String(req.user.collegeId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
      }
    }

    route.stops.sort((a, b) => a.order - b.order);

    const assignedBuses = await Bus.find({ assignedRoute: route._id })
      .populate({ path: 'assignedDriver', populate: { path: 'user', select: 'fullName' } });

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
 * Create route with road-based driving path calculation and college association
 * POST /api/routes
 */
exports.createRoute = async (req, res) => {
  try {
    const {
      collegeId: bodyCollegeId,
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

    const targetCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College selection is required.' });
    }

    if (!name || !code) {
      return res.status(400).json({
        success: false,
        message: 'Route name and code are required.',
      });
    }

    const college = await College.findById(targetCollegeId);
    if (!college) {
      return res.status(400).json({ success: false, message: 'Invalid college selected.' });
    }

    const normalizedCode = code.toUpperCase().trim();
    const existing = await Route.findOne({
      collegeId: college._id,
      $or: [{ code: normalizedCode }, { name: name.trim() }],
    });

    if (existing) {
      return res.status(400).json({
        success: false,
        message: `A route with this code or name already exists for ${college.collegeName}.`,
      });
    }

    const orderedStopsInput = stops
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((s, idx) => ({
        stop: s.stop?._id || s.stop,
        order: idx + 1,
        scheduledTimeOffsetMinutes: s.scheduledTimeOffsetMinutes || idx * 4,
      }));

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
        : { name: startingLocation || college.location || 'Hyderabad', latitude: 17.385, longitude: 78.4867 });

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
            name: destination || college.collegeName,
            latitude: college.latitude || 17.3806,
            longitude: college.longitude || 78.3826,
          });

    let roadGeometry = [];
    let legDistances = [];
    let legDurations = [];
    let distanceKm = 0;
    let estimatedDurationMinutes = 0;
    let returnRoadGeometry = [];
    let returnLegDistances = [];
    let returnLegDurations = [];
    let returnDistanceKm = 0;
    let returnEstimatedDurationMinutes = 0;
    let uturnCount = 0;
    let routingWarnings = [];
    let alignedMap = new Map();
    let routingStatus = 'ok';
    let routingError = '';

    if (orderedWaypoints.length >= 2) {
      const { onwardCalc, returnCalc, alignedMap: aMap } = await buildBidirectionalRoutePaths(orderedWaypoints, true);
      alignedMap = aMap;
      if (onwardCalc.success) {
        roadGeometry = onwardCalc.roadGeometry;
        legDistances = onwardCalc.legDistances;
        legDurations = onwardCalc.legDurations;
        distanceKm = onwardCalc.distanceKm;
        estimatedDurationMinutes = onwardCalc.estimatedDurationMinutes;
        uturnCount = onwardCalc.uturnCount || 0;
        routingWarnings = onwardCalc.routingWarnings || [];
      } else {
        routingStatus = 'error';
        routingError = onwardCalc.error;
      }
      if (returnCalc?.success) {
        returnRoadGeometry = returnCalc.roadGeometry;
        returnLegDistances = returnCalc.legDistances;
        returnLegDurations = returnCalc.legDurations;
        returnDistanceKm = returnCalc.distanceKm;
        returnEstimatedDurationMinutes = returnCalc.estimatedDurationMinutes;
      }
    }

    const route = new Route({
      collegeId: college._id,
      academicYear: academicYear || '2026–27',
      busNumber: (busNumber || normalizedCode).toUpperCase().trim(),
      name: name.trim(),
      code: normalizedCode,
      startingLocation: startingLocation || resolvedStartPoint.name,
      destination: destination || college.collegeName,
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
      returnRoadGeometry,
      returnLegDistances,
      returnLegDurations,
      returnDistanceKm,
      returnEstimatedDurationMinutes,
      uturnCount,
      routingWarnings,
      routingStatus,
      routingError,
      distanceKm,
      estimatedDurationMinutes,
    });

    await route.save();
    await syncRouteStops(route._id, college._id, orderedStopsInput, alignedMap);
    await route.populate('collegeId', 'collegeName code location');
    await route.populate('stops.stop');

    return res.status(201).json({
      success: true,
      message:
        routingStatus === 'ok'
          ? 'Route created and mapped along road network.'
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

    if (!assertCollegeAccess(req, route.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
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
      const orderedStopsInput = stops
        .slice()
        .sort((a, b) => (a.order || 0) - (b.order || 0))
        .map((s, idx) => ({
          stop: s.stop?._id || s.stop,
          order: idx + 1,
          scheduledTimeOffsetMinutes: s.scheduledTimeOffsetMinutes || idx * 4,
        }));
      route.stops = orderedStopsInput;

      const stopIds = orderedStopsInput.map((s) => s.stop);
      const stopDocs = await Stop.find({ _id: { $in: stopIds } });
      const stopMap = new Map(stopDocs.map((d) => [String(d._id), d]));
      const orderedWaypoints = orderedStopsInput.map((s) => stopMap.get(String(s.stop))).filter(Boolean);

      if (orderedWaypoints.length > 0 && !startPoint) {
        route.startPoint = {
          name: route.startingLocation || orderedWaypoints[0].name,
          latitude: orderedWaypoints[0].latitude,
          longitude: orderedWaypoints[0].longitude,
          address: orderedWaypoints[0].address,
        };
      }
      if (orderedWaypoints.length > 0 && !endPoint) {
        const lastWp = orderedWaypoints[orderedWaypoints.length - 1];
        route.endPoint = {
          name: route.destination || lastWp.name,
          latitude: lastWp.latitude,
          longitude: lastWp.longitude,
          address: lastWp.address,
        };
      }

      let alignedMap = new Map();
      if (orderedWaypoints.length >= 2) {
        const { onwardCalc, returnCalc, alignedMap: aMap } = await buildBidirectionalRoutePaths(orderedWaypoints, true);
        alignedMap = aMap;
        if (onwardCalc.success) {
          route.roadGeometry = onwardCalc.roadGeometry;
          route.distanceKm = onwardCalc.distanceKm;
          route.estimatedDurationMinutes = onwardCalc.estimatedDurationMinutes;
          route.legDistances = onwardCalc.legDistances;
          route.legDurations = onwardCalc.legDurations;
          route.uturnCount = onwardCalc.uturnCount || 0;
          route.routingWarnings = onwardCalc.routingWarnings || [];
          route.routingStatus = 'ok';
          route.routingError = '';
        } else {
          route.roadGeometry = [];
          route.routingStatus = 'error';
          route.routingError = onwardCalc.error;
        }
        if (returnCalc?.success) {
          route.returnRoadGeometry = returnCalc.roadGeometry;
          route.returnLegDistances = returnCalc.legDistances;
          route.returnLegDurations = returnCalc.legDurations;
          route.returnDistanceKm = returnCalc.distanceKm;
          route.returnEstimatedDurationMinutes = returnCalc.estimatedDurationMinutes;
        }
      } else {
        route.roadGeometry = [];
        route.returnRoadGeometry = [];
      }

      await syncRouteStops(route._id, route.collegeId, orderedStopsInput, alignedMap);
    }

    await route.save();
    await route.populate('collegeId', 'collegeName code location');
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

    if (!assertCollegeAccess(req, route.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
    }

    const orderedWaypoints = (route.stops || [])
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => s.stop)
      .filter(Boolean);

    const { onwardCalc, returnCalc, alignedMap } = await buildBidirectionalRoutePaths(
      orderedWaypoints,
      Boolean(req.body?.realignStops !== false)
    );
    if (onwardCalc.success) {
      route.roadGeometry = onwardCalc.roadGeometry;
      route.distanceKm = onwardCalc.distanceKm;
      route.estimatedDurationMinutes = onwardCalc.estimatedDurationMinutes;
      route.legDistances = onwardCalc.legDistances;
      route.legDurations = onwardCalc.legDurations;
      route.uturnCount = onwardCalc.uturnCount || 0;
      route.routingWarnings = onwardCalc.routingWarnings || [];
      route.routingStatus = 'ok';
      route.routingError = '';

      if (returnCalc?.success) {
        route.returnRoadGeometry = returnCalc.roadGeometry;
        route.returnLegDistances = returnCalc.legDistances;
        route.returnLegDurations = returnCalc.legDurations;
        route.returnDistanceKm = returnCalc.distanceKm;
        route.returnEstimatedDurationMinutes = returnCalc.estimatedDurationMinutes;
      }

      const stopsSyncInput = (route.stops || []).map((s) => ({
        stop: s.stop?._id || s.stop,
        order: s.order,
        scheduledTimeOffsetMinutes: s.scheduledTimeOffsetMinutes,
      }));
      await syncRouteStops(route._id, route.collegeId, stopsSyncInput, alignedMap);
      await route.save();

      return res.status(200).json({
        success: true,
        message: 'Road path and directional stop coordinates recalculated successfully.',
        route,
      });
    } else {
      route.roadGeometry = [];
      route.routingStatus = 'error';
      route.routingError = onwardCalc.error;
      await route.save();

      return res.status(422).json({
        success: false,
        message: onwardCalc.error,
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

    if (!assertCollegeAccess(req, route.collegeId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
    }

    await Bus.updateMany({ assignedRoute: route._id }, { assignedRoute: null });
    await Student.updateMany({ assignedRoute: route._id }, { assignedRoute: null });
    await RouteStop.deleteMany({ route: route._id });
    await Route.findByIdAndDelete(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Route deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
