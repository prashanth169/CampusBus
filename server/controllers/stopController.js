const Stop = require('../models/Stop');
const Student = require('../models/Student');
const Route = require('../models/Route');
const RouteStop = require('../models/RouteStop');
const {
  geocodeHyderabadPlace,
  reverseGeocodeCoordinates,
  calculateRoadRoute,
  snapCoordinateToRoad,
  alignStopsToMainRoadAndDirections,
  proposeGoogleRoadSnapForStop,
} = require('../services/routingService');
const { calculateDistanceMeters } = require('../services/geoService');
const { fuzzyFilterAndRank } = require('../utils/fuzzySearch');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');

/**
 * Search locations via local shared stops + Google Places / Nominatim
 * GET /api/stops/geocode?q=...
 */
exports.geocodeLocation = async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) {
      return res.status(200).json({ success: true, suggestions: [] });
    }

    const allCandidateStops = await Stop.find({ isActive: { $ne: false } }).lean();
    const existingStops = fuzzyFilterAndRank(allCandidateStops, q, (s) => [s.name, s.area, s.address]).slice(0, 6);

    const localSuggestions = existingStops.map((s) => ({
      placeId: `stop_${s._id}`,
      stopId: s._id,
      name: s.name,
      area: s.area || 'Hyderabad',
      displayName: `${s.name}, ${s.area || 'Hyderabad'} (Shared Predefined Stop)`,
      address: s.address || `${s.name}, ${s.area || 'Hyderabad'}`,
      latitude: s.latitude,
      longitude: s.longitude,
      isSavedStop: true,
    }));

    const remoteSuggestions = await geocodeHyderabadPlace(q);

    const combined = [...localSuggestions];
    for (const r of remoteSuggestions) {
      if (
        !combined.some(
          (c) =>
            c.name.toLowerCase() === r.name.toLowerCase() &&
            Math.abs(c.latitude - r.latitude) < 0.002
        )
      ) {
        combined.push(r);
      }
    }

    return res.status(200).json({
      success: true,
      suggestions: combined.slice(0, 10),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Reverse geocode coordinates to address & area
 * GET /api/stops/reverse-geocode?lat=...&lng=...
 */
exports.reverseGeocode = async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ success: false, message: 'Valid lat and lng are required.' });
    }
    const result = await reverseGeocodeCoordinates(lat, lng);
    return res.status(200).json({
      success: true,
      result,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get all shared & college stops
 * GET /api/stops
 */
exports.getAllStops = async (req, res) => {
  try {
    const { search, collegeId } = req.query;
    const query = { isActive: { $ne: false } };

    if (collegeId) {
      query.createdByCollege = collegeId;
    }

    let stops = await Stop.find(query)
      .populate('createdByCollege', 'collegeName code')
      .sort({ name: 1 })
      .lean();

    if (search && search.trim()) {
      stops = fuzzyFilterAndRank(stops, search.trim(), (s) => [
        s.name,
        s.area,
        s.address,
        s.createdByCollege?.collegeName,
      ]);
    }

    return res.status(200).json({
      success: true,
      count: stops.length,
      stops,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create a new stop (prevents unnecessary duplication across colleges)
 * POST /api/stops
 */
exports.createStop = async (req, res) => {
  try {
    const { name, latitude, longitude, address, landmark, area, collegeId: bodyCollegeId, verificationStatus } =
      req.body;

    if (!name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Stop name and map location coordinates are required.',
      });
    }

    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ success: false, message: 'Valid latitude and longitude are required.' });
    }

    const trimmedName = name.trim();

    // Prevent unnecessary duplication: check if an existing shared stop with matching name exists within 150m
    const candidates = await Stop.find({
      name: { $regex: `^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
      isActive: { $ne: false },
    }).populate('createdByCollege', 'collegeName code');

    for (const existing of candidates) {
      const dist = calculateDistanceMeters(lat, lng, existing.latitude, existing.longitude);
      if (dist <= 150) {
        return res.status(200).json({
          success: true,
          reusedExisting: true,
          message: `Reusing existing shared stop "${existing.name}" (${dist}m away) to avoid duplicate records.`,
          stop: existing,
        });
      }
    }

    const ownerCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);

    const roadSnaps = await snapCoordinateToRoad(lat, lng, null, 2);
    const topSnap = roadSnaps[0] || null;
    const snapDist = topSnap ? topSnap.distanceMeters : 0;

    const stop = new Stop({
      name: trimmedName,
      area: (area || trimmedName).trim(),
      city: 'Hyderabad, Telangana',
      latitude: lat,
      longitude: lng,
      originalCoordinates: { latitude: lat, longitude: lng },
      onwardCoordinates: req.body.onwardCoordinates || {
        latitude: topSnap && snapDist <= 120 ? topSnap.latitude : lat,
        longitude: topSnap && snapDist <= 120 ? topSnap.longitude : lng,
        snapped: Boolean(topSnap && snapDist > 2 && snapDist <= 120),
        roadSegmentId: topSnap?.roadSegmentId || '',
        roadName: topSnap?.roadName || '',
        distanceFromOriginalM: snapDist,
        status: topSnap && snapDist <= 85 ? 'snapped' : 'needs_review',
      },
      address: (address || `${trimmedName}, Hyderabad, Telangana`).trim(),
      landmark: landmark || '',
      createdByCollege: ownerCollegeId || null,
      createdByUser: req.user?._id || null,
      isShared: true,
      verificationStatus: verificationStatus || 'verified',
      needsManualReview: Boolean(topSnap && snapDist > 85),
      reviewReason:
        topSnap && snapDist > 85
          ? `Nearest road segment is ${snapDist}m from marker; verify stop position.`
          : '',
    });

    await stop.save();
    await stop.populate('createdByCollege', 'collegeName code');

    return res.status(201).json({
      success: true,
      reusedExisting: false,
      message: 'Stop saved successfully and available for reuse.',
      stop,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update stop (only owning college admin or superadmin can edit; preserves shared integrity)
 * PUT /api/stops/:id
 */
exports.updateStop = async (req, res) => {
  try {
    const { name, latitude, longitude, address, landmark, area, isActive, verificationStatus } = req.body;
    const stop = await Stop.findById(req.params.id);

    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    if (
      req.user.role === 'admin' &&
      stop.createdByCollege &&
      !assertCollegeAccess(req, stop.createdByCollege)
    ) {
      return res.status(403).json({
        success: false,
        message:
          'This predefined stop belongs to another college and cannot be modified. You can reuse it in your routes or create a new stop.',
      });
    }

    const coordsChanged =
      (latitude !== undefined && Number(latitude) !== stop.latitude) ||
      (longitude !== undefined && Number(longitude) !== stop.longitude);

    if (name) stop.name = name.trim();
    if (area !== undefined) stop.area = area.trim();
    if (latitude !== undefined) stop.latitude = Number(latitude);
    if (longitude !== undefined) stop.longitude = Number(longitude);
    if (coordsChanged) {
      stop.originalCoordinates = { latitude: stop.latitude, longitude: stop.longitude };
      const roadSnaps = await snapCoordinateToRoad(stop.latitude, stop.longitude, stop.bearing || null, 2);
      const topSnap = roadSnaps[0] || null;
      const snapDist = topSnap ? topSnap.distanceMeters : 0;
      stop.onwardCoordinates = {
        latitude: topSnap && snapDist <= 120 ? topSnap.latitude : stop.latitude,
        longitude: topSnap && snapDist <= 120 ? topSnap.longitude : stop.longitude,
        bearing: stop.bearing || null,
        snapped: Boolean(topSnap && snapDist > 2 && snapDist <= 120),
        roadSegmentId: topSnap?.roadSegmentId || '',
        roadName: topSnap?.roadName || '',
        distanceFromOriginalM: snapDist,
        status: topSnap && snapDist <= 85 ? 'snapped' : 'needs_review',
      };
    }
    if (req.body.onwardCoordinates) stop.onwardCoordinates = req.body.onwardCoordinates;
    if (req.body.returnCoordinates) stop.returnCoordinates = req.body.returnCoordinates;
    if (address !== undefined) stop.address = address.trim();
    if (landmark !== undefined) stop.landmark = landmark;
    if (isActive !== undefined) stop.isActive = isActive;
    if (verificationStatus) stop.verificationStatus = verificationStatus;

    await stop.save();

    const affectedRoutes = [];
    if (coordsChanged) {
      const routes = await Route.find({ 'stops.stop': stop._id }).populate('stops.stop');
      for (const route of routes) {
        const orderedWaypoints = (route.stops || [])
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => s.stop)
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
          await route.save();
          affectedRoutes.push({ id: route._id, code: route.code, routingStatus: route.routingStatus });
        }
      }
    }

    return res.status(200).json({
      success: true,
      message:
        affectedRoutes.length > 0
          ? `Stop updated and ${affectedRoutes.length} route(s) recalculated along road network.`
          : 'Stop updated successfully.',
      stop,
      recalculatedRoutes: affectedRoutes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete stop (blocked if used by other colleges' routes or created by another college)
 * DELETE /api/stops/:id
 */
exports.deleteStop = async (req, res) => {
  try {
    const stop = await Stop.findById(req.params.id);
    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    if (
      req.user.role === 'admin' &&
      stop.createdByCollege &&
      !assertCollegeAccess(req, stop.createdByCollege)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: This predefined stop belongs to another college and cannot be deleted.',
      });
    }

    // Prevent deleting a stop still referenced by other colleges' routes
    if (req.user.role === 'admin') {
      const otherCollegeRoutes = await Route.countDocuments({
        'stops.stop': stop._id,
        collegeId: { $ne: req.user.collegeId },
      });
      if (otherCollegeRoutes > 0) {
        return res.status(400).json({
          success: false,
          message: 'Cannot delete this shared stop because it is actively used in another college route.',
        });
      }
    }

    await Student.updateMany({ assignedStop: stop._id }, { assignedStop: null });
    const affectedRoutes = await Route.find({ 'stops.stop': stop._id });
    await Route.updateMany({}, { $pull: { stops: { stop: stop._id } } });
    await RouteStop.deleteMany({ stop: stop._id });

    await Stop.findByIdAndDelete(req.params.id);

    for (const r of affectedRoutes) {
      const freshRoute = await Route.findById(r._id).populate('stops.stop');
      if (freshRoute) {
        const orderedWaypoints = (freshRoute.stops || [])
          .slice()
          .sort((a, b) => a.order - b.order)
          .map((s) => s.stop)
          .filter(Boolean);
        if (orderedWaypoints.length >= 2) {
          const calc = await calculateRoadRoute(orderedWaypoints);
          freshRoute.roadGeometry = calc.success ? calc.roadGeometry : [];
          freshRoute.routingStatus = calc.success ? 'ok' : 'error';
          freshRoute.routingError = calc.success ? '' : calc.error;
          if (calc.success) {
            freshRoute.distanceKm = calc.distanceKm;
            freshRoute.estimatedDurationMinutes = calc.estimatedDurationMinutes;
          }
          await freshRoute.save();
        }
      }
    }

    return res.status(200).json({
      success: true,
      message: 'Stop deleted successfully.',
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Propose a road-snapped coordinate fix for a stop using Google Roads API
 * Preserves existing stop coordinates until an admin explicitly approves.
 * POST /api/stops/:id/propose-road-fix
 */
exports.proposeStopRoadFix = async (req, res) => {
  try {
    const stop = await Stop.findById(req.params.id);
    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    if (
      req.user.role === 'admin' &&
      stop.createdByCollege &&
      !assertCollegeAccess(req, stop.createdByCollege)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: This predefined stop belongs to another college and cannot be modified.',
      });
    }

    const proposal = await proposeGoogleRoadSnapForStop({
      latitude: stop.latitude,
      longitude: stop.longitude,
      name: stop.name,
    });

    if (!proposal.success) {
      return res.status(200).json({
        success: false,
        googleMapsConfigured: Boolean(proposal.googleMapsConfigured),
        message: proposal.message,
        stop,
      });
    }

    if (!stop.originalCoordinates || typeof stop.originalCoordinates.latitude !== 'number') {
      stop.originalCoordinates = {
        latitude: stop.latitude,
        longitude: stop.longitude,
      };
    }

    stop.proposedCorrection = proposal.proposed;
    await stop.save();

    return res.status(200).json({
      success: true,
      message: 'Proposed road-aligned stop position ready for admin approval.',
      proposed: proposal.proposed,
      stop,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Approve & apply a proposed or manually adjusted road-aligned stop position,
 * then recalculate affected route geometries.
 * POST /api/stops/:id/approve-road-fix
 */
exports.approveStopRoadFix = async (req, res) => {
  try {
    const stop = await Stop.findById(req.params.id);
    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    if (
      req.user.role === 'admin' &&
      stop.createdByCollege &&
      !assertCollegeAccess(req, stop.createdByCollege)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: This predefined stop belongs to another college and cannot be modified.',
      });
    }

    const reqLat = req.body?.latitude !== undefined ? Number(req.body.latitude) : null;
    const reqLng = req.body?.longitude !== undefined ? Number(req.body.longitude) : null;
    const proposed = stop.proposedCorrection;

    const targetLat =
      Number.isFinite(reqLat)
        ? reqLat
        : proposed && typeof proposed.latitude === 'number'
        ? proposed.latitude
        : null;
    const targetLng =
      Number.isFinite(reqLng)
        ? reqLng
        : proposed && typeof proposed.longitude === 'number'
        ? proposed.longitude
        : null;

    if (!Number.isFinite(targetLat) || !Number.isFinite(targetLng)) {
      return res.status(400).json({
        success: false,
        message: 'No proposed or valid coordinates available to approve.',
      });
    }

    if (!stop.originalCoordinates || typeof stop.originalCoordinates.latitude !== 'number') {
      stop.originalCoordinates = {
        latitude: stop.latitude,
        longitude: stop.longitude,
      };
    }

    stop.latitude = Number(targetLat.toFixed(6));
    stop.longitude = Number(targetLng.toFixed(6));
    stop.onwardCoordinates = {
      ...(stop.onwardCoordinates || {}),
      latitude: stop.latitude,
      longitude: stop.longitude,
      snapped: true,
      roadName: req.body?.roadName || proposed?.roadName || stop.onwardCoordinates?.roadName || '',
      distanceFromOriginalM: calculateDistanceMeters(
        stop.originalCoordinates.latitude,
        stop.originalCoordinates.longitude,
        stop.latitude,
        stop.longitude
      ),
      status: 'snapped',
    };
    stop.proposedCorrection = {
      ...(proposed?.toObject ? proposed.toObject() : proposed || {}),
      latitude: stop.latitude,
      longitude: stop.longitude,
      status: 'approved',
      proposedAt: new Date(),
    };
    stop.verificationStatus = 'verified';

    await stop.save();

    const affectedRoutes = [];
    const routes = await Route.find({ 'stops.stop': stop._id }).populate('stops.stop');
    for (const route of routes) {
      const orderedWaypoints = (route.stops || [])
        .slice()
        .sort((a, b) => a.order - b.order)
        .map((s) => s.stop)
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
          route.routingStatus = 'error';
          route.routingError = calc.error;
        }
        await route.save();
        affectedRoutes.push({ id: route._id, code: route.code, routingStatus: route.routingStatus });
      }
    }

    return res.status(200).json({
      success: true,
      message: `Stop road location approved and ${affectedRoutes.length} route(s) updated.`,
      stop,
      recalculatedRoutes: affectedRoutes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
