/**
 * Geo calculation utilities for CampusBus (Multi-College Smart Transit)
 */

const EARTH_RADIUS_KM = 6371;
const GPS_STALE_SECONDS = 120; // >2 mins triggers stale indicator
const GPS_OFFLINE_SECONDS = 600; // >10 mins hides unreliable live GPS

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
 * Smooth speed using recent GPS polyline history (EMA) to prevent erratic ETA jumps.
 * Clamps extreme GPS spikes to [14, 55] km/h and defaults to 26 km/h urban speed when paused in traffic.
 */
function computeSmoothedSpeedKmh(currentSpeed = 0, history = []) {
  const recentSamples = (history || [])
    .slice(-5)
    .map((pt) => Number(pt?.speed))
    .filter((s) => Number.isFinite(s) && s >= 4 && s <= 85);

  const rawCurr = Number(currentSpeed);
  if (Number.isFinite(rawCurr) && rawCurr >= 4 && rawCurr <= 85) {
    recentSamples.push(rawCurr);
  }

  if (recentSamples.length === 0) {
    return 26; // Realistic Hyderabad urban bus moving average
  }

  // Weighted EMA giving stronger weight to latest readings while smoothing noise
  let ema = recentSamples[0];
  const alpha = 0.4;
  for (let i = 1; i < recentSamples.length; i += 1) {
    ema = alpha * recentSamples[i] + (1 - alpha) * ema;
  }

  return Math.max(14, Math.min(55, Math.round(ema)));
}

/**
 * Evaluate GPS freshness so students never see misleading ETAs from old coordinates
 */
function evaluateGpsStatus(location, now = new Date()) {
  if (
    !location ||
    typeof location.latitude !== 'number' ||
    typeof location.longitude !== 'number'
  ) {
    return {
      gpsStatus: 'offline',
      gpsAgeSeconds: null,
      etaReliable: false,
      gpsMessage: 'Driver GPS unavailable. Awaiting live signal from vehicle.',
    };
  }

  const updatedAt = location.updatedAt ? new Date(location.updatedAt) : null;
  if (!updatedAt || Number.isNaN(updatedAt.getTime())) {
    return {
      gpsStatus: 'live',
      gpsAgeSeconds: 0,
      etaReliable: true,
      gpsMessage: 'Live GPS active',
    };
  }

  const ageSeconds = Math.max(0, Math.round((now.getTime() - updatedAt.getTime()) / 1000));
  if (ageSeconds > GPS_OFFLINE_SECONDS) {
    return {
      gpsStatus: 'offline',
      gpsAgeSeconds: ageSeconds,
      etaReliable: false,
      gpsMessage: `GPS signal outdated (${Math.round(ageSeconds / 60)} min ago). Live ETA unavailable.`,
    };
  }
  if (ageSeconds > GPS_STALE_SECONDS) {
    return {
      gpsStatus: 'stale',
      gpsAgeSeconds: ageSeconds,
      etaReliable: true,
      gpsMessage: `GPS last updated ${Math.round(ageSeconds / 60)} min ago — ETA may lag slightly.`,
    };
  }
  return {
    gpsStatus: 'live',
    gpsAgeSeconds: ageSeconds,
    etaReliable: true,
    gpsMessage: 'Live GPS active',
  };
}

/**
 * Calculate Estimated Time of Arrival (ETA) in minutes
 */
function calculateEtaMinutes(distanceMeters, speedKmh = 26, isRoadDistance = false) {
  if (distanceMeters <= 80) return 0;
  const effectiveSpeed = Math.max(Number(speedKmh) || 26, 14);
  const distanceKm = distanceMeters / 1000;
  const hours = (distanceKm * (isRoadDistance ? 1 : 1.25)) / effectiveSpeed;
  return Math.max(1, Math.round(hours * 60));
}

function getEffectiveStopCoords(stopDoc, direction = 'onward') {
  if (!stopDoc) return null;
  if (
    Number.isFinite(stopDoc.effectiveLatitude) &&
    Number.isFinite(stopDoc.effectiveLongitude)
  ) {
    return {
      latitude: stopDoc.effectiveLatitude,
      longitude: stopDoc.effectiveLongitude,
    };
  }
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
 * Determine the next upcoming stop and accurate per-stop ETAs along the route.
 * Combines live GPS position, route polyline geometry, stored road leg durations,
 * and smoothed vehicle speed (with monotonicity guard via previousStopIndex).
 */
function determineNextStop(
  currentLat,
  currentLng,
  stops = [],
  currentSpeedKmh = 26,
  legDistances = [],
  legDurations = [],
  options = {}
) {
  if (!stops || stops.length === 0) return null;
  const direction = options.direction === 'return' ? 'return' : 'onward';
  const stopsAlreadyOrdered = Boolean(options.stopsAlreadyOrdered);
  const roadGeometry = Array.isArray(options.roadGeometry) ? options.roadGeometry : [];
  const prevStopIndex = Number.isFinite(options.previousStopIndex) ? options.previousStopIndex : 0;
  const nowMs = options.now instanceof Date ? options.now.getTime() : Date.now();
  const smoothedSpeed = computeSmoothedSpeedKmh(currentSpeedKmh, options.polylineHistory || []);

  const orderedStops = stopsAlreadyOrdered
    ? stops.slice()
    : direction === 'return'
    ? stops.slice().reverse()
    : stops.slice();

  let minDistance = Infinity;
  let closestIndex = 0;

  // Prefer forward progress along the route to avoid oscillating between nearby opposite stops
  const searchStart = Math.max(0, Math.min(prevStopIndex - 1, orderedStops.length - 1));
  for (let i = searchStart; i < orderedStops.length; i += 1) {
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

  // Fallback full scan if vehicle is unexpectedly far from forward window
  if (minDistance > 2500 && searchStart > 0) {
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
  }

  let targetIndex = closestIndex;
  if (minDistance < 150 && closestIndex < orderedStops.length - 1) {
    targetIndex = closestIndex + 1;
  }
  if (prevStopIndex > targetIndex && minDistance > 350) {
    targetIndex = Math.min(prevStopIndex, orderedStops.length - 1);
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
  const busGeom = roadGeometry.length >= 2 ? findNearestGeometryIndex(currentLat, currentLng, roadGeometry) : null;

  if (busGeom && busGeom.index >= 0 && busGeom.distanceMeters <= 1200) {
    const stopGeom = findNearestGeometryIndex(targetCoords.latitude, targetCoords.longitude, roadGeometry);
    if (stopGeom.index > busGeom.index) {
      const gDist = geometryDistanceMeters(roadGeometry, busGeom.index, stopGeom.index);
      if (Number.isFinite(gDist) && gDist >= targetDist * 0.85) {
        targetDist = gDist;
        usedRoadGeometry = true;
      }
    }
  }

  // Blend instantaneous smoothed speed ETA with stored road leg duration ratio if available
  const speedBasedEta = calculateEtaMinutes(targetDist, smoothedSpeed, usedRoadGeometry);
  let etaMinutes = speedBasedEta;
  const incomingLegIdx = targetIndex - 1;
  if (
    incomingLegIdx >= 0 &&
    Number.isFinite(legDurations[incomingLegIdx]) &&
    Number.isFinite(legDistances[incomingLegIdx]) &&
    legDistances[incomingLegIdx] > 0
  ) {
    const ratio = Math.min(1.5, targetDist / legDistances[incomingLegIdx]);
    const legScaledEta = Math.max(1, Math.round(legDurations[incomingLegIdx] * ratio));
    etaMinutes = targetDist <= 80 ? 0 : Math.max(1, Math.round(0.55 * legScaledEta + 0.45 * speedBasedEta));
  }

  const bearingToNext = calculateHeading(currentLat, currentLng, targetCoords.latitude, targetCoords.longitude);

  // Build cumulative road distance + ETA for EVERY upcoming stop independently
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
      const legIndex = stopsAlreadyOrdered
        ? i - 1
        : direction === 'return'
        ? orderedStops.length - 1 - i
        : i - 1;
      const storedDist = legDistances[legIndex];
      const storedDur = legDurations[legIndex];

      let legDist =
        Number.isFinite(storedDist) && storedDist > 0
          ? storedDist
          : calculateDistanceMeters(prevCoords.latitude, prevCoords.longitude, stCoords.latitude, stCoords.longitude);

      // Refine using route geometry when legDistances are missing
      if ((!Number.isFinite(storedDist) || storedDist <= 0) && roadGeometry.length >= 2) {
        const pGeom = findNearestGeometryIndex(prevCoords.latitude, prevCoords.longitude, roadGeometry);
        const cGeom = findNearestGeometryIndex(stCoords.latitude, stCoords.longitude, roadGeometry);
        if (pGeom.index >= 0 && cGeom.index > pGeom.index) {
          const gd = geometryDistanceMeters(roadGeometry, pGeom.index, cGeom.index);
          if (Number.isFinite(gd) && gd > 0) legDist = gd;
        }
      }

      const legSpeedEta = calculateEtaMinutes(legDist, smoothedSpeed, Number.isFinite(storedDist));
      const legEta =
        Number.isFinite(storedDur) && storedDur > 0
          ? Math.max(1, Math.round(0.65 * storedDur + 0.35 * legSpeedEta))
          : legSpeedEta;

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
      order: i + 1,
      distanceMeters: cumulativeDist,
      etaMinutes: cumulativeEta,
      estimatedArrivalIso: new Date(nowMs + cumulativeEta * 60000).toISOString(),
      bearing: brng,
      directionLabel: headingToDirection(brng),
    });
  }

  return {
    stopId: target._id || target.id,
    name: target.name,
    latitude: targetCoords.latitude,
    longitude: targetCoords.longitude,
    order: targetIndex + 1,
    currentStopIndex: targetIndex,
    distanceMeters: targetDist,
    etaMinutes,
    estimatedArrivalIso: new Date(nowMs + etaMinutes * 60000).toISOString(),
    smoothedSpeedKmh: smoothedSpeed,
    bearingToNext,
    directionToNext: headingToDirection(bearingToNext),
    isApproaching: targetDist < 500,
    upcomingStops,
  };
}

module.exports = {
  GPS_STALE_SECONDS,
  GPS_OFFLINE_SECONDS,
  calculateDistanceMeters,
  calculateHeading,
  headingToDirection,
  computeSmoothedSpeedKmh,
  evaluateGpsStatus,
  calculateEtaMinutes,
  determineNextStop,
};
