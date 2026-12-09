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
 * Uses realistic Hyderabad urban transit speed (min 20 km/h)
 */
function calculateEtaMinutes(distanceMeters, speedKmh = 28) {
  if (distanceMeters <= 80) return 0;
  const effectiveSpeed = Math.max(Number(speedKmh) || 28, 20);
  const distanceKm = distanceMeters / 1000;
  // Road factor ~1.25x over straight-line distance when leg distance is unavailable
  const hours = (distanceKm * 1.25) / effectiveSpeed;
  return Math.max(1, Math.round(hours * 60));
}

/**
 * Determine the next upcoming stop and ETA for all upcoming stops along the route.
 */
function determineNextStop(currentLat, currentLng, stops = [], currentSpeedKmh = 28, legDistances = [], legDurations = []) {
  if (!stops || stops.length === 0) return null;

  let minDistance = Infinity;
  let closestIndex = 0;

  for (let i = 0; i < stops.length; i++) {
    const s = stops[i].stop || stops[i];
    if (s && s.latitude && s.longitude) {
      const dist = calculateDistanceMeters(currentLat, currentLng, s.latitude, s.longitude);
      if (dist < minDistance) {
        minDistance = dist;
        closestIndex = i;
      }
    }
  }

  // If bus is within 150m of closest stop and not at final destination, advance to next stop
  let targetIndex = closestIndex;
  if (minDistance < 150 && closestIndex < stops.length - 1) {
    targetIndex = closestIndex + 1;
  }

  const target = stops[targetIndex].stop || stops[targetIndex];
  if (!target) return null;

  const targetDist = calculateDistanceMeters(currentLat, currentLng, target.latitude, target.longitude);
  const etaMinutes = calculateEtaMinutes(targetDist, currentSpeedKmh);

  // Build upcoming stops list with cumulative road ETA & distance
  const upcomingStops = [];
  let cumulativeDist = targetDist;
  let cumulativeEta = etaMinutes;

  for (let i = targetIndex; i < stops.length; i++) {
    const st = stops[i].stop || stops[i];
    if (!st) continue;
    if (i > targetIndex) {
      const prevSt = stops[i - 1].stop || stops[i - 1];
      const legDist =
        legDistances[i - 1] ||
        calculateDistanceMeters(prevSt.latitude, prevSt.longitude, st.latitude, st.longitude);
      const legEta = legDurations[i - 1] || calculateEtaMinutes(legDist, currentSpeedKmh);
      cumulativeDist += legDist;
      cumulativeEta += legEta;
    }
    upcomingStops.push({
      stopId: st._id || st.id,
      name: st.name,
      order: stops[i].order ?? i + 1,
      distanceMeters: cumulativeDist,
      etaMinutes: cumulativeEta,
    });
  }

  return {
    stopId: target._id || target.id,
    name: target.name,
    order: stops[targetIndex].order ?? targetIndex + 1,
    currentStopIndex: targetIndex,
    distanceMeters: targetDist,
    etaMinutes,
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
