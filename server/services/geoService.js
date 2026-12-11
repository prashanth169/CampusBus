/**
 * Geo utilities for CampusBus.
 * Geofencing & stop-sequence progression ONLY (NO straight-line or arbitrary-speed ETA calculations).
 */

const EARTH_RADIUS_KM = 6371;
const GPS_STALE_SECONDS = 120;
const GPS_OFFLINE_SECONDS = 600;

/**
 * Pure geometric distance in meters for stop-arrival geofencing (<150m check ONLY; never used for ETA).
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

function headingToDirection(heading = 0) {
  const dirs = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
  const idx = Math.round((heading % 360) / 45) % 8;
  return dirs[idx];
}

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
      gpsMessage: `GPS signal outdated (${Math.round(ageSeconds / 60)} min ago). Live location paused.`,
    };
  }
  if (ageSeconds > GPS_STALE_SECONDS) {
    return {
      gpsStatus: 'stale',
      gpsAgeSeconds: ageSeconds,
      etaReliable: true,
      gpsMessage: `GPS last updated ${Math.round(ageSeconds / 60)} min ago.`,
    };
  }
  return {
    gpsStatus: 'live',
    gpsAgeSeconds: ageSeconds,
    etaReliable: true,
    gpsMessage: 'Live GPS active',
  };
}

function getEffectiveStopCoords(stopDoc, direction = 'onward') {
  if (!stopDoc) return null;
  if (Number.isFinite(stopDoc.effectiveLatitude) && Number.isFinite(stopDoc.effectiveLongitude)) {
    return { latitude: stopDoc.effectiveLatitude, longitude: stopDoc.effectiveLongitude };
  }
  if (direction === 'return' && Number.isFinite(stopDoc.returnCoordinates?.latitude)) {
    return { latitude: stopDoc.returnCoordinates.latitude, longitude: stopDoc.returnCoordinates.longitude };
  }
  if (Number.isFinite(stopDoc.onwardCoordinates?.latitude)) {
    return { latitude: stopDoc.onwardCoordinates.latitude, longitude: stopDoc.onwardCoordinates.longitude };
  }
  if (Number.isFinite(stopDoc.latitude) && Number.isFinite(stopDoc.longitude)) {
    return { latitude: stopDoc.latitude, longitude: stopDoc.longitude };
  }
  return null;
}

/**
 * Identify passed stops, next target stop, and upcoming stop sequence using geofencing ONLY.
 * Does NOT fabricate ETA or travel duration.
 */
function determineNextStopSequence(currentLat, currentLng, stops = [], options = {}) {
  if (!stops || stops.length === 0) return null;
  const direction = options.direction === 'return' ? 'return' : 'onward';
  const stopsAlreadyOrdered = Boolean(options.stopsAlreadyOrdered);
  const prevStopIndex = Number.isFinite(options.previousStopIndex) ? options.previousStopIndex : 0;

  const orderedStops = stopsAlreadyOrdered
    ? stops.slice()
    : direction === 'return'
    ? stops.slice().reverse()
    : stops.slice();

  let minDistance = Infinity;
  let closestIndex = 0;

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

  const geofenceMeters = calculateDistanceMeters(
    currentLat,
    currentLng,
    targetCoords.latitude,
    targetCoords.longitude
  );

  const upcomingStops = [];
  for (let i = targetIndex; i < orderedStops.length; i += 1) {
    const st = orderedStops[i].stop || orderedStops[i];
    const stCoords = getEffectiveStopCoords(st, direction);
    if (!st || !stCoords) continue;
    const brng = calculateHeading(currentLat, currentLng, stCoords.latitude, stCoords.longitude);
    upcomingStops.push({
      stopId: String(st._id || st.id || ''),
      name: st.name,
      area: st.area || '',
      latitude: stCoords.latitude,
      longitude: stCoords.longitude,
      order: i + 1,
      distanceMeters: null, // Populated exclusively from Google Maps routing API
      etaMinutes: null, // Populated exclusively from Google Maps routing API
      estimatedArrivalIso: null,
      bearing: brng,
      directionLabel: headingToDirection(brng),
    });
  }

  return {
    stopId: target._id || target.id || null,
    name: target.name,
    latitude: targetCoords.latitude,
    longitude: targetCoords.longitude,
    order: targetIndex + 1,
    currentStopIndex: targetIndex,
    isApproaching: geofenceMeters < 500,
    bearingToNext: calculateHeading(currentLat, currentLng, targetCoords.latitude, targetCoords.longitude),
    directionToNext: headingToDirection(
      calculateHeading(currentLat, currentLng, targetCoords.latitude, targetCoords.longitude)
    ),
    passedStopIds: orderedStops
      .slice(0, targetIndex)
      .map((s) => String((s.stop || s)?._id || (s.stop || s)?.id || '')),
    upcomingStops,
  };
}

module.exports = {
  GPS_STALE_SECONDS,
  GPS_OFFLINE_SECONDS,
  calculateDistanceMeters,
  calculateHeading,
  headingToDirection,
  evaluateGpsStatus,
  determineNextStopSequence,
};
