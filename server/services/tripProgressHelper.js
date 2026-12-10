const { determineNextStop, evaluateGpsStatus, computeSmoothedSpeedKmh, headingToDirection } = require('./geoService');
const { getOrderedRouteSequence } = require('../utils/scheduleUtils');

/**
 * Shared directional stop-sequence & real-time ETA calculator used identically
 * across HTTP location updates, Socket.IO GPS broadcasts, and live bus status polls.
 */
function computeLiveTripProgress({
  route,
  trip = null,
  latitude,
  longitude,
  speed = 0,
  heading = 0,
  updatedAt = new Date(),
  college = null,
  now = new Date(),
}) {
  const gpsMeta = evaluateGpsStatus({ latitude, longitude, updatedAt }, now);

  if (!route || !route.stops || route.stops.length === 0) {
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection: trip?.tripType === 'evening_drop' ? 'college_to_stops' : 'stops_to_college',
      nextStopInfo: null,
      upcomingStops: [],
    };
  }

  const travelDirection = trip?.tripType === 'evening_drop' ? 'college_to_stops' : 'stops_to_college';
  const seq = getOrderedRouteSequence(route, travelDirection, college || route.collegeId || null);
  const smoothedSpeed = computeSmoothedSpeedKmh(speed, trip?.polylineHistory || []);

  if (!gpsMeta.etaReliable || typeof latitude !== 'number' || typeof longitude !== 'number') {
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection,
      storedDirection: seq.storedDirection,
      smoothedSpeedKmh: smoothedSpeed,
      nextStopInfo: null,
      upcomingStops: [],
    };
  }

  const nextStopInfo = determineNextStop(
    Number(latitude),
    Number(longitude),
    seq.stops,
    smoothedSpeed,
    seq.legDistances,
    seq.legDurations,
    {
      direction: seq.directionMode,
      stopsAlreadyOrdered: true,
      roadGeometry: seq.roadGeometry,
      polylineHistory: trip?.polylineHistory || [],
      previousStopIndex: Math.max(0, (trip?.currentStopIndex || 1) - 1),
      now,
    }
  );

  return {
    ...gpsMeta,
    direction: headingToDirection(heading || 0),
    travelDirection,
    storedDirection: seq.storedDirection,
    smoothedSpeedKmh: smoothedSpeed,
    nextStopInfo,
    upcomingStops: nextStopInfo?.upcomingStops || [],
  };
}

module.exports = { computeLiveTripProgress };
