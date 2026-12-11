const { determineNextStopSequence, evaluateGpsStatus, headingToDirection } = require('./geoService');
const { calculateGoogleLiveBusEtas } = require('./routingService');
const { getOrderedRouteSequence } = require('../utils/scheduleUtils');

/**
 * Compute live trip progress using geofenced stop order + Google Maps Routes/Directions API ETA ONLY.
 * Never falls back to displacement or fabricated speed math when Google Maps API is unavailable.
 */
async function computeLiveTripProgress({
  route,
  trip = null,
  latitude,
  longitude,
  heading = 0,
  updatedAt = new Date(),
  college = null,
  now = new Date(),
}) {
  const gpsMeta = evaluateGpsStatus({ latitude, longitude, updatedAt }, now);
  const travelDirection =
    trip?.direction ||
    (trip?.tripType === 'evening_drop' ? 'college_to_stops' : 'stops_to_college');

  // Support driver-customized trip sequence (intermediate stops) when present on Trip
  const hasCustomStops = Array.isArray(trip?.customStops) && trip.customStops.length >= 2;
  let seqStops = [];
  let seqDirectionMode = travelDirection === 'college_to_stops' ? 'return' : 'onward';

  if (hasCustomStops) {
    seqStops = trip.customStops
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((cs, idx) => ({
        order: idx + 1,
        stop: {
          _id: cs.stop || `custom_${idx}`,
          id: cs.stop || `custom_${idx}`,
          name: cs.name,
          area: cs.area || '',
          latitude: cs.latitude,
          longitude: cs.longitude,
        },
      }));
  } else if (route?.stops?.length > 0) {
    const seq = getOrderedRouteSequence(route, travelDirection, college || route.collegeId || null);
    seqStops = seq.stops;
    seqDirectionMode = seq.directionMode;
  }

  if (seqStops.length === 0) {
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection,
      etaAvailable: false,
      etaStatus: 'unavailable',
      etaMessage: 'No stops configured on this route.',
      passedStopIds: [],
      nextStopInfo: null,
      upcomingStops: [],
    };
  }

  if (!gpsMeta.etaReliable || typeof latitude !== 'number' || typeof longitude !== 'number') {
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection,
      etaAvailable: false,
      etaStatus: 'unavailable',
      etaMessage: gpsMeta.gpsMessage,
      passedStopIds: [],
      nextStopInfo: null,
      upcomingStops: [],
    };
  }

  const stopProgress = determineNextStopSequence(
    Number(latitude),
    Number(longitude),
    seqStops,
    {
      direction: seqDirectionMode,
      stopsAlreadyOrdered: true,
      previousStopIndex: Math.max(0, (trip?.currentStopIndex || 1) - 1),
    }
  );

  if (!stopProgress) {
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection,
      etaAvailable: false,
      etaStatus: 'unavailable',
      etaMessage: 'Could not determine stop sequence.',
      passedStopIds: [],
      nextStopInfo: null,
      upcomingStops: [],
    };
  }

  // Strictly query Google Maps routing API for road distance & ETA
  const googleEtaRes = await calculateGoogleLiveBusEtas({
    busLat: Number(latitude),
    busLng: Number(longitude),
    upcomingStops: stopProgress.upcomingStops,
    now,
  });

  if (googleEtaRes.success && googleEtaRes.etaAvailable) {
    const etaByOrder = new Map(googleEtaRes.stops.map((s) => [s.order, s]));
    const enrichedUpcoming = stopProgress.upcomingStops.map((u) => {
      const g = etaByOrder.get(u.order);
      return {
        ...u,
        distanceMeters: g ? g.distanceMeters : null,
        etaMinutes: g ? g.etaMinutes : null,
        estimatedArrivalIso: g ? g.estimatedArrivalIso : null,
      };
    });

    const first = enrichedUpcoming[0] || {};
    return {
      ...gpsMeta,
      direction: headingToDirection(heading || 0),
      travelDirection,
      etaAvailable: true,
      etaProvider: googleEtaRes.provider,
      trafficAware: Boolean(googleEtaRes.trafficAware),
      etaStatus: 'ok',
      etaMessage: 'Live Google Maps traffic-aware ETA active.',
      passedStopIds: stopProgress.passedStopIds,
      nextStopInfo: {
        ...stopProgress,
        distanceMeters: first.distanceMeters ?? null,
        etaMinutes: first.etaMinutes ?? null,
        estimatedArrivalIso: first.estimatedArrivalIso ?? null,
        upcomingStops: enrichedUpcoming,
      },
      upcomingStops: enrichedUpcoming,
    };
  }

  return {
    ...gpsMeta,
    direction: headingToDirection(heading || 0),
    travelDirection,
    etaAvailable: false,
    etaProvider: null,
    trafficAware: false,
    etaStatus: 'unavailable',
    etaMessage: googleEtaRes.message || 'Live Google Maps ETA unavailable.',
    passedStopIds: stopProgress.passedStopIds,
    nextStopInfo: {
      ...stopProgress,
      distanceMeters: null,
      etaMinutes: null,
      estimatedArrivalIso: null,
    },
    upcomingStops: stopProgress.upcomingStops,
  };
}

module.exports = { computeLiveTripProgress };
