/**
 * Geo calculation utilities for CampusBus (Vasavi College of Engineering, Hyderabad)
 */

const EARTH_RADIUS_KM = 6371;

/**
 * Calculate distance in meters between two lat/lng coordinates (Haversine formula)
 */
function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 1000);
}

/**
 * Calculate bearing/heading in degrees (0 - 360) from point 1 to point 2
 */
function calculateHeading(lat1, lon1, lat2, lon2) {
  const y = Math.sin(((lon2 - lon1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lon2 - lon1) * Math.PI) / 180);
  const bearing = (Math.atan2(y, x) * 180) / Math.PI;
  return Math.round((bearing + 360) % 360);
}

/**
 * Convert heading degrees to compass direction string
 */
function headingToDirection(heading = 0) {
  const dirs = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
  const idx = Math.round(((heading % 360) / 45)) % 8;
  return dirs[idx];
}

/**
 * Calculate Estimated Time of Arrival (ETA) in minutes
 * Uses realistic Hyderabad urban transit speed (min 20 km/h) and optional exact road distance
 */
function calculateEtaMinutes(distanceMeters, speedKmh = 28, isRoadDistance = false) {
  if (distanceMeters <= 80) return 0;
  const effectiveSpeed = Math.max(Number(speedKmh) || 28, 20);
  const distanceKm = distanceMeters / 1000;
  // Road factor 1.25x only when straight-line fallback is used
  const hours = (distanceKm * (isRoadDistance ? 1 : 1.25)) / effectiveSpeed;
  return Math.max(1, Math.round(hours * 60));
}

function getEffectiveStopCoords(stopDoc, direction = 'onward') {
  if (!stopDoc) return null;
  if (direction === 'return' && Number.isFinite(stopDoc.returnCoordinates?.latitude)) {
    return {
      latitude: stopDoc.returnCoordinates.latitude,
      longitude: stopDoc.returnCoordinates.longitude,
    };
  }
  if (Number.isFinite(stopDoc.onwardCoordinates?.latitude)) {
    return {
      latitude: stopDoc.onwardCoordinates.latitude,
      longitude: stopDoc.onwardCoordinates.longitude,
    };
  }
  if (Number.isFinite(stopDoc.latitude) && Number.isFinite(stopDoc.longitude)) {
    return { latitude: stopDoc.latitude, longitude: stopDoc.longitude };
  }
  return null;
}

function findNearestGeometryIndex(lat, lng, roadGeometry = []) {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < roadGeometry.length; i += 1) {
    const pt = roadGeometry[i];
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const d = calculateDistanceMeters(lat, lng, pt[0], pt[1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, distanceMeters: bestDist };
}

function geometryDistanceMeters(roadGeometry, fromIdx, toIdx) {
  if (!Array.isArray(roadGeometry) || fromIdx < 0 || toIdx <= fromIdx) return null;
  let total = 0;
  for (let i = fromIdx; i < toIdx; i += 1) {
    total += calculateDistanceMeters(
      roadGeometry[i][0],
      roadGeometry[i][1],
      roadGeometry[i + 1][0],
      roadGeometry[i + 1][1]
    );
  }
  return Math.round(total);
}

/**
 * Determine the next upcoming stop and ETA for all upcoming stops along the route
 * using directional stop coordinates, route geometry, and stored OSRM/Google leg distances/durations.
 */
function determineNextStop(
  currentLat,
  currentLng,
  stops = [],
  currentSpeedKmh = 28,
  legDistances = [],
  legDurations = [],
  options = {}
) {
  if (!stops || stops.length === 0) return null;
  const direction = options.direction === 'return' ? 'return' : 'onward';
  const roadGeometry = Array.isArray(options.roadGeometry) ? options.roadGeometry : [];
  const orderedStops = direction === 'return' ? stops.slice().reverse() : stops;

  let minDistance = Infinity;
  let closestIndex = 0;

  for (let i = 0; i < orderedStops.length; i += 1) {
    const s = orderedStops[i].stop || orderedStops[i];
    const coords = getEffectiveStopCoords(s, direction);
    if (coords) {
      const dist = calculateDistanceMeters(currentLat, currentLng, coords.latitude, coords.longitude);
      if (dist < minDistance) {
        minDistance = dist;
        closestIndex = i;
      }
    }
  }

  // If bus is within 150m of closest stop and not at final destination, advance to next stop
  let targetIndex = closestIndex;
  if (minDistance < 150 && closestIndex < orderedStops.length - 1) {
    targetIndex = closestIndex + 1;
  }

  const target = orderedStops[targetIndex].stop || orderedStops[targetIndex];
  const targetCoords = getEffectiveStopCoords(target, direction);
  if (!target || !targetCoords) return null;

  let targetDist = calculateDistanceMeters(
    currentLat,
    currentLng,
    targetCoords.latitude,
    targetCoords.longitude
  );
  let usedRoadGeometry = false;

  if (roadGeometry.length >= 2) {
    const busGeom = findNearestGeometryIndex(currentLat, currentLng, roadGeometry);
    const stopGeom = findNearestGeometryIndex(targetCoords.latitude, targetCoords.longitude, roadGeometry);
    if (
      busGeom.index >= 0 &&
      stopGeom.index > busGeom.index &&
      busGeom.distanceMeters <= 800
    ) {
      const gDist = geometryDistanceMeters(roadGeometry, busGeom.index, stopGeom.index);
      if (Number.isFinite(gDist) && gDist >= targetDist * 0.85) {
        targetDist = gDist;
        usedRoadGeometry = true;
      }
    }
  }

  const etaMinutes = calculateEtaMinutes(targetDist, currentSpeedKmh, usedRoadGeometry);
  const bearingToNext = calculateHeading(currentLat, currentLng, targetCoords.latitude, targetCoords.longitude);

  // Build upcoming stops list with cumulative road ETA & distance
  const upcomingStops = [];
  let cumulativeDist = targetDist;
  let cumulativeEta = etaMinutes;

  for (let i = targetIndex; i < orderedStops.length; i += 1) {
    const st = orderedStops[i].stop || orderedStops[i];
    const stCoords = getEffectiveStopCoords(st, direction);
    if (!st || !stCoords) continue;

    if (i > targetIndex) {
      const prevSt = orderedStops[i - 1].stop || orderedStops[i - 1];
      const prevCoords = getEffectiveStopCoords(prevSt, direction) || targetCoords;
      const legIndex = direction === 'return' ? orderedStops.length - 1 - i : i - 1;
      const storedDist = legDistances[legIndex];
      const storedDur = legDurations[legIndex];
      const legDist =
        Number.isFinite(storedDist) && storedDist > 0
          ? storedDist
          : calculateDistanceMeters(prevCoords.latitude, prevCoords.longitude, stCoords.latitude, stCoords.longitude);
      const legEta =
        Number.isFinite(storedDur) && storedDur > 0
          ? storedDur
          : calculateEtaMinutes(legDist, currentSpeedKmh, Number.isFinite(storedDist));
      cumulativeDist += legDist;
      cumulativeEta += legEta;
    }

    const brng = calculateHeading(currentLat, currentLng, stCoords.latitude, stCoords.longitude);
    upcomingStops.push({
      stopId: st._id || st.id,
      name: st.name,
      area: st.area || '',
      latitude: stCoords.latitude,
      longitude: stCoords.longitude,
      order: orderedStops[i].order ?? i + 1,
      distanceMeters: cumulativeDist,
      etaMinutes: cumulativeEta,
      bearing: brng,
      directionLabel: headingToDirection(brng),
    });
  }

  return {
    stopId: target._id || target.id,
    name: target.name,
    latitude: targetCoords.latitude,
    longitude: targetCoords.longitude,
    order: orderedStops[targetIndex].order ?? targetIndex + 1,
    currentStopIndex: targetIndex,
    distanceMeters: targetDist,
    etaMinutes,
    bearingToNext,
    directionToNext: headingToDirection(bearingToNext),
    isApproaching: targetDist < 500,
    upcomingStops,
  };
}

module.exports = {
  calculateDistanceMeters,
  calculateHeading,
  headingToDirection,
  calculateEtaMinutes,
  determineNextStop,
};
