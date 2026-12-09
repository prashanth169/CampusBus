const Stop = require('../models/Stop');
const Student = require('../models/Student');
const Route = require('../models/Route');
const { geocodeHyderabadPlace, calculateRoadRoute } = require('../services/routingService');

/**
 * Search Hyderabad locations via local stops + Nominatim (bounded to Hyderabad)
 * GET /api/stops/geocode?q=...
 */
exports.geocodeLocation = async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) {
      return res.status(200).json({ success: true, suggestions: [] });
    }

    // 1. Check matching existing Hyderabad stops first
    const existingStops = await Stop.find({
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { area: { $regex: q, $options: 'i' } },
        { address: { $regex: q, $options: 'i' } },
      ],
    })
      .limit(4)
      .lean();

    const localSuggestions = existingStops.map((s) => ({
      placeId: `stop_${s._id}`,
      name: s.name,
      area: s.area || 'Hyderabad',
      displayName: `${s.name}, ${s.area || 'Hyderabad'}, Telangana (Saved Stop)`,
      latitude: s.latitude,
      longitude: s.longitude,
      isSavedStop: true,
    }));

    // 2. Query Nominatim restricted to Hyderabad
    const remoteSuggestions = await geocodeHyderabadPlace(q);

    // Combine & deduplicate by rough location/name
    const combined = [...localSuggestions];
    for (const r of remoteSuggestions) {
      if (!combined.some((c) => c.name.toLowerCase() === r.name.toLowerCase() && Math.abs(c.latitude - r.latitude) < 0.002)) {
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
 * Get all stops
 * GET /api/stops
 */
exports.getAllStops = async (req, res) => {
  try {
    const stops = await Stop.find().sort({ name: 1 });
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
 * Create a new stop
 * POST /api/stops
 */
exports.createStop = async (req, res) => {
  try {
    const { name, latitude, longitude, address, landmark, area } = req.body;

    if (!name || latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Stop name and map location are required.',
      });
    }

    const stop = new Stop({
      name: name.trim(),
      area: (area || name).trim(),
      city: 'Hyderabad, Telangana',
      latitude: Number(latitude),
      longitude: Number(longitude),
      address: address || `${name.trim()}, Hyderabad, Telangana`,
      landmark: landmark || '',
    });

    await stop.save();

    return res.status(201).json({
      success: true,
      message: 'Stop saved successfully.',
      stop,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update stop and automatically recalculate road routes containing this stop
 * PUT /api/stops/:id
 */
exports.updateStop = async (req, res) => {
  try {
    const { name, latitude, longitude, address, landmark, area, isActive } = req.body;
    const stop = await Stop.findById(req.params.id);

    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    const coordsChanged =
      (latitude !== undefined && Number(latitude) !== stop.latitude) ||
      (longitude !== undefined && Number(longitude) !== stop.longitude);

    if (name) stop.name = name.trim();
    if (area !== undefined) stop.area = area.trim();
    if (latitude !== undefined) stop.latitude = Number(latitude);
    if (longitude !== undefined) stop.longitude = Number(longitude);
    if (address !== undefined) stop.address = address;
    if (landmark !== undefined) stop.landmark = landmark;
    if (isActive !== undefined) stop.isActive = isActive;

    await stop.save();

    // If coordinates changed, automatically recalculate affected road routes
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
          ? `Stop updated and ${affectedRoutes.length} route(s) recalculated along Hyderabad roads.`
          : 'Stop updated successfully.',
      stop,
      recalculatedRoutes: affectedRoutes,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete stop
 * DELETE /api/stops/:id
 */
exports.deleteStop = async (req, res) => {
  try {
    const stop = await Stop.findById(req.params.id);
    if (!stop) {
      return res.status(404).json({ success: false, message: 'Stop not found.' });
    }

    // Unlink stop from students
    await Student.updateMany({ assignedStop: stop._id }, { assignedStop: null });
    // Remove stop from routes
    const affectedRoutes = await Route.find({ 'stops.stop': stop._id });
    await Route.updateMany({}, { $pull: { stops: { stop: stop._id } } });

    await Stop.findByIdAndDelete(req.params.id);

    // Recalculate affected routes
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
