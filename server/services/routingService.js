const axios = require('axios');

const HYDERABAD_VIEWBOX = '78.15,17.65,78.75,17.15'; // West,North,East,South
const EARTH_RADIUS_M = 6371000;

const toRad = (deg) => (deg * Math.PI) / 180;
const toDeg = (rad) => (rad * 180) / Math.PI;

function haversineMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calculateBearingDeg(lat1, lng1, lat2, lng2) {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dLambda = toRad(lng2 - lng1);
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function destinationPoint(lat, lng, bearingDeg, distanceMeters) {
  const angDist = distanceMeters / EARTH_RADIUS_M;
  const brng = toRad(bearingDeg);
  const phi1 = toRad(lat);
  const lambda1 = toRad(lng);
  const phi2 = Math.asin(
    Math.sin(phi1) * Math.cos(angDist) +
      Math.cos(phi1) * Math.sin(angDist) * Math.cos(brng)
  );
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angDist) * Math.cos(phi1),
      Math.cos(angDist) - Math.sin(phi1) * Math.sin(phi2)
    );
  return {
    latitude: Number(toDeg(phi2).toFixed(6)),
    longitude: Number(toDeg(lambda2).toFixed(6)),
  };
}

/**
 * Compute perpendicular distance and projected point from P onto segment A->B
 */
function projectOntoCorridor(pLat, pLng, aLat, aLng, bLat, bLng) {
  const cosLat = Math.cos(toRad((aLat + bLat) / 2));
  const ax = aLng * cosLat;
  const ay = aLat;
  const bx = bLng * cosLat;
  const by = bLat;
  const px = pLng * cosLat;
  const py = pLat;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    return { latitude: pLat, longitude: pLng, offsetMeters: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projLat = ay + t * dy;
  const projLng = (ax + t * dx) / cosLat;
  const offsetMeters = Math.round(haversineMeters(pLat, pLng, projLat, projLng));
  return {
    latitude: Number(projLat.toFixed(6)),
    longitude: Number(projLng.toFixed(6)),
    offsetMeters,
  };
}

async function snapCoordinateToRoad(lat, lng, bearingDeg = null, number = 3) {
  try {
    const params = { number };
    if (Number.isFinite(bearingDeg)) {
      params.bearings = `${Math.round((bearingDeg + 360) % 360)},45`;
    }
    const resp = await axios.get(
      `https://router.project-osrm.org/nearest/v1/driving/${lng},${lat}`,
      { params, timeout: 7000 }
    );
    if (resp.data?.code === 'Ok' && Array.isArray(resp.data.waypoints) && resp.data.waypoints.length > 0) {
      return resp.data.waypoints.map((wp) => ({
        latitude: Number(wp.location[1].toFixed(6)),
        longitude: Number(wp.location[0].toFixed(6)),
        distanceMeters: Math.round(wp.distance || 0),
        roadName: wp.name || '',
        roadSegmentId: Array.isArray(wp.nodes) ? wp.nodes.join('-') : wp.name || '',
      }));
    }
  } catch (err) {
    // Graceful fallback when OSRM nearest is unavailable
  }
  return [];
}

/**
 * Dynamic main-road alignment & bidirectional (onward + return) positioning for any stop sequence.
 * Never invents opposite-side points if OSRM cannot verify a nearby road within safe distance.
 */
async function alignStopsToMainRoadAndDirections(waypoints = []) {
  const valid = waypoints.filter(
    (p) => p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude))
  );
  if (valid.length === 0) return [];

  const results = [];
  for (let i = 0; i < valid.length; i += 1) {
    const wp = valid[i];
    const origLat = Number(wp.originalCoordinates?.latitude ?? wp.latitude);
    const origLng = Number(wp.originalCoordinates?.longitude ?? wp.longitude);

    let bearing = Number.isFinite(wp.bearing) ? wp.bearing : null;
    if (bearing === null && valid.length >= 2) {
      const prev = valid[Math.max(0, i - 1)];
      const next = valid[Math.min(valid.length - 1, i + 1)];
      bearing = Math.round(
        calculateBearingDeg(
          Number(prev.latitude),
          Number(prev.longitude),
          Number(next.latitude),
          Number(next.longitude)
        )
      );
    }

    // Detect if intermediate stop lies off the main corridor (e.g., side street)
    let probeLat = origLat;
    let probeLng = origLng;
    let offCorridorMeters = 0;
    if (i > 0 && i < valid.length - 1) {
      const prev = valid[i - 1];
      const next = valid[i + 1];
      const proj = projectOntoCorridor(
        origLat,
        origLng,
        Number(prev.latitude),
        Number(prev.longitude),
        Number(next.latitude),
        Number(next.longitude)
      );
      offCorridorMeters = proj.offsetMeters;
      // If stop appears >35m and <=100m off the corridor line, test corridor main road point first
      if (proj.offsetMeters > 35 && proj.offsetMeters <= 100) {
        probeLat = proj.latitude;
        probeLng = proj.longitude;
      }
    }

    // 1. Snap onward stop location to road along travel bearing
    const onwardCandidates = await snapCoordinateToRoad(probeLat, probeLng, bearing, 4);
    const bestOnward =
      onwardCandidates.find((c) => c.roadName && haversineMeters(origLat, origLng, c.latitude, c.longitude) <= 120) ||
      onwardCandidates.find((c) => haversineMeters(origLat, origLng, c.latitude, c.longitude) <= 120) ||
      null;

    const onwardDistFromOrig = bestOnward
      ? Math.round(haversineMeters(origLat, origLng, bestOnward.latitude, bestOnward.longitude))
      : 0;

    let onwardCoordinates;
    let needsManualReview = false;
    let reviewReason = '';

    if (bestOnward && onwardDistFromOrig <= 120) {
      onwardCoordinates = {
        latitude: bestOnward.latitude,
        longitude: bestOnward.longitude,
        bearing,
        snapped: onwardDistFromOrig > 2,
        roadSegmentId: bestOnward.roadSegmentId,
        roadName: bestOnward.roadName || wp.area || '',
        distanceFromOriginalM: onwardDistFromOrig,
        status: onwardDistFromOrig <= 85 ? 'snapped' : 'needs_review',
      };
      if (onwardDistFromOrig > 85 || offCorridorMeters > 100) {
        needsManualReview = true;
        reviewReason = `Stop is ${onwardDistFromOrig}m from nearest verified road point; please confirm main-road stop placement.`;
      }
    } else {
      onwardCoordinates = {
        latitude: origLat,
        longitude: origLng,
        bearing,
        snapped: false,
        roadSegmentId: '',
        roadName: '',
        distanceFromOriginalM: 0,
        status: onwardCandidates.length > 0 ? 'needs_review' : 'verified',
      };
      if (onwardCandidates.length > 0) {
        needsManualReview = true;
        reviewReason = 'Nearest drivable road exceeds 120m safe snapping radius.';
      }
    }

    // 2. Determine opposite-carriageway return stop position (India LHT: opposite lane is ~15m to the right = bearing + 90)
    const returnBearing = bearing !== null ? (bearing + 180) % 360 : null;
    let returnCoordinates;
    if (bearing !== null) {
      const oppositeProbe = destinationPoint(
        onwardCoordinates.latitude,
        onwardCoordinates.longitude,
        (bearing + 90) % 360,
        16
      );
      const returnCandidates = await snapCoordinateToRoad(
        oppositeProbe.latitude,
        oppositeProbe.longitude,
        returnBearing,
        4
      );
      const bestReturn =
        returnCandidates.find(
          (c) =>
            haversineMeters(onwardCoordinates.latitude, onwardCoordinates.longitude, c.latitude, c.longitude) <= 85 &&
            (!onwardCoordinates.roadName || !c.roadName || c.roadName.toLowerCase() === onwardCoordinates.roadName.toLowerCase())
        ) ||
        returnCandidates.find(
          (c) =>
            haversineMeters(onwardCoordinates.latitude, onwardCoordinates.longitude, c.latitude, c.longitude) <= 85
        ) ||
        null;

      if (bestReturn) {
        const retDist = Math.round(haversineMeters(origLat, origLng, bestReturn.latitude, bestReturn.longitude));
        returnCoordinates = {
          latitude: bestReturn.latitude,
          longitude: bestReturn.longitude,
          bearing: returnBearing,
          snapped: true,
          roadSegmentId: bestReturn.roadSegmentId,
          roadName: bestReturn.roadName || onwardCoordinates.roadName,
          distanceFromOriginalM: retDist,
          status: retDist <= 90 ? 'snapped' : 'needs_review',
        };
      } else {
        returnCoordinates = {
          latitude: origLat,
          longitude: origLng,
          bearing: returnBearing,
          snapped: false,
          roadSegmentId: '',
          roadName: '',
          distanceFromOriginalM: 0,
          status: 'needs_review',
        };
        if (!needsManualReview) {
          needsManualReview = true;
          reviewReason = 'Could not automatically verify opposite-side return carriageway; marked for admin review.';
        }
      }
    } else {
      returnCoordinates = {
        latitude: origLat,
        longitude: origLng,
        bearing: null,
        snapped: false,
        roadSegmentId: '',
        roadName: '',
        distanceFromOriginalM: 0,
        status: 'needs_review',
      };
    }

    results.push({
      stopId: wp._id || wp.id || null,
      name: wp.name || '',
      originalCoordinates: { latitude: origLat, longitude: origLng },
      onwardCoordinates,
      returnCoordinates,
      bearing,
      needsManualReview,
      reviewReason,
    });
  }

  return results;
}

const isGoogleMapsConfigured = () => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  return (
    !!key &&
    !key.includes('YOUR_GOOGLE_MAPS_API_KEY') &&
    !key.includes('placeholder') &&
    key.trim().length > 15
  );
};

function decodeGooglePolyline(encoded) {
  const points = [];
  let index = 0;
  const len = encoded.length;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

/**
 * Calculate realistic driving route through consecutive waypoints.
 * Dynamically honors onward/return directional coordinates & travel bearings to prevent U-turns.
 */
async function calculateRoadRoute(waypoints = [], options = {}) {
  const direction = options.direction === 'return' ? 'return' : 'onward';
  const resolvedPoints = waypoints.map((p) => {
    if (!p) return null;
    const dirCoord =
      direction === 'return'
        ? p.returnCoordinates
        : p.onwardCoordinates;
    const lat = Number(dirCoord?.latitude ?? p.latitude);
    const lng = Number(dirCoord?.longitude ?? p.longitude);
    const brng = Number.isFinite(dirCoord?.bearing) ? dirCoord.bearing : p.bearing;
    return {
      ...p,
      latitude: lat,
      longitude: lng,
      bearing: brng,
    };
  });

  const validPoints = resolvedPoints.filter(
    (p) =>
      p &&
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      p.latitude >= -90 &&
      p.latitude <= 90 &&
      p.longitude >= -180 &&
      p.longitude <= 180
  );

  // Dynamically compute travel bearings along the sequence when absent to prevent opposite-carriageway U-turns
  const bearingPoints = validPoints.map((p, idx) => {
    if (Number.isFinite(p.bearing) && p.bearing >= 0 && p.bearing <= 360) {
      return p;
    }
    const prev = validPoints[Math.max(0, idx - 1)];
    const next = validPoints[Math.min(validPoints.length - 1, idx + 1)];
    const autoBearing =
      prev && next && (prev.latitude !== next.latitude || prev.longitude !== next.longitude)
        ? Math.round(calculateBearingDeg(prev.latitude, prev.longitude, next.latitude, next.longitude))
        : null;
    return { ...p, bearing: autoBearing };
  });

  if (validPoints.length < 2) {
    return {
      success: false,
      error: 'At least two valid stops are required.',
      roadGeometry: [],
    };
  }

  // Google Maps Directions API
  if (isGoogleMapsConfigured()) {
    try {
      const origin = `${validPoints[0].latitude},${validPoints[0].longitude}`;
      const destination = `${validPoints[validPoints.length - 1].latitude},${validPoints[validPoints.length - 1].longitude}`;
      const middle = validPoints.slice(1, -1).map((p) => `${p.latitude},${p.longitude}`);

      const params = {
        origin,
        destination,
        mode: 'driving',
        departure_time: 'now',
        traffic_model: 'best_guess',
        key: process.env.GOOGLE_MAPS_API_KEY,
        optimize: false,
      };
      if (middle.length > 0) {
        params.waypoints = middle.join('|');
      }

      const resp = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
        params,
        timeout: 15000,
      });

      if (resp.data.status === 'OK' && resp.data.routes?.length > 0) {
        const route = resp.data.routes[0];
        const legs = route.legs || [];
        const legDistances = legs.map((l) => l.distance?.value || 0);
        const legDurations = legs.map((l) =>
          Math.max(1, Math.round((l.duration_in_traffic?.value || l.duration?.value || 60) / 60))
        );
        const roadGeometry = [];

        for (const leg of legs) {
          for (const step of leg.steps || []) {
            if (step.polyline?.points) {
              roadGeometry.push(...decodeGooglePolyline(step.polyline.points));
            }
          }
        }

        if (roadGeometry.length >= 2) {
          const totalMeters = legDistances.reduce((a, b) => a + b, 0);
          return {
            success: true,
            provider: 'google_directions',
            roadGeometry,
            distanceKm: Math.round(totalMeters / 100) / 10,
            estimatedDurationMinutes: legDurations.reduce((a, b) => a + b, 0),
            legDistances,
            legDurations,
          };
        }
      }
      console.warn('[RoutingService] Google routing unavailable:', resp.data.status);
    } catch (error) {
      console.warn('[RoutingService] Google error:', error.message);
    }
  }

  // OSRM fallback (with directional bearings & U-turn minimization)
  try {
    const runOsrmRequest = async (pts, useBearings = true) => {
      const coordinates = pts.map((p) => `${p.longitude},${p.latitude}`).join(';');
      const radiuses = pts.map(() => '75').join(';');
      const params = {
        overview: 'full',
        geometries: 'geojson',
        steps: true,
        continue_straight: 'true',
        radiuses,
      };
      if (useBearings && pts.some((p) => Number.isFinite(p.bearing))) {
        params.bearings = pts
          .map((p) => (Number.isFinite(p.bearing) && p.bearing >= 0 && p.bearing <= 360 ? `${p.bearing},60` : ''))
          .join(';');
      }
      const response = await axios.get(`https://router.project-osrm.org/route/v1/driving/${coordinates}`, {
        params,
        timeout: 20000,
      });
      return response.data;
    };

    let osrmData = await runOsrmRequest(bearingPoints, true);
    if (osrmData.code !== 'Ok' || !osrmData.routes?.length) {
      // Retry without strict bearing filters in case a terminal loop or turnaround needs unconstrained heading
      osrmData = await runOsrmRequest(validPoints, false);
    }

    if (osrmData.code !== 'Ok' || !osrmData.routes?.length) {
      return {
        success: false,
        error: osrmData.message || 'No suitable road route found.',
        roadGeometry: [],
      };
    }

    const route = osrmData.routes[0];
    const roadGeometry = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const legs = route.legs || [];
    const legDistances = legs.map((l) => Math.round(l.distance || 0));
    const legDurations = legs.map((l) => Math.max(1, Math.round((l.duration || 60) / 60)));

    let uturnCount = 0;
    const routingWarnings = [];
    for (let li = 0; li < legs.length; li += 1) {
      for (const step of legs[li].steps || []) {
        const mod = step.maneuver?.modifier || '';
        const typ = step.maneuver?.type || '';
        if (mod === 'uturn' || typ === 'uturn') {
          uturnCount += 1;
          routingWarnings.push(`Possible U-turn near segment ${li + 1}${step.name ? ` (${step.name})` : ''}`);
        }
      }
    }

    if (roadGeometry.length < 2) {
      return {
        success: false,
        error: 'Road geometry is empty.',
        roadGeometry: [],
      };
    }

    return {
      success: true,
      provider: 'osrm',
      direction,
      roadGeometry,
      distanceKm: Math.round(route.distance / 100) / 10,
      estimatedDurationMinutes: Math.max(1, Math.round(route.duration / 60)),
      legDistances,
      legDurations,
      uturnCount,
      routingWarnings,
    };
  } catch (error) {
    console.error('[RoutingService] OSRM error:', error.message);
    return {
      success: false,
      error: error.message,
      roadGeometry: [],
    };
  }
}

/**
 * Geocode a place search query using Google Places Text Search (if configured) + Nominatim (Hyderabad / Telangana biased).
 */
async function geocodeHyderabadPlace(query) {
  if (!query || !query.trim()) return [];
  const trimmed = query.trim();

  if (isGoogleMapsConfigured()) {
    try {
      const gResp = await axios.get('https://maps.googleapis.com/maps/api/place/textsearch/json', {
        params: {
          query: trimmed.toLowerCase().includes('hyderabad') ? trimmed : `${trimmed}, Hyderabad, Telangana`,
          location: '17.3850,78.4867',
          radius: 35000,
          key: process.env.GOOGLE_MAPS_API_KEY,
        },
        timeout: 7000,
      });

      if (gResp.data.status === 'OK' && Array.isArray(gResp.data.results) && gResp.data.results.length > 0) {
        return gResp.data.results.slice(0, 8).map((item) => {
          const formatted = item.formatted_address || '';
          const parts = formatted.split(',').map((s) => s.trim());
          return {
            placeId: `g_${item.place_id}`,
            name: item.name || parts[0],
            area: parts[1] || 'Hyderabad',
            displayName: formatted || item.name,
            address: formatted || item.name,
            latitude: Number(item.geometry?.location?.lat),
            longitude: Number(item.geometry?.location?.lng),
            provider: 'google',
          };
        });
      }
    } catch (err) {
      console.warn('[RoutingService] Google Places search error:', err.message);
    }
  }

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: trimmed.toLowerCase().includes('hyderabad') ? trimmed : `${trimmed}, Hyderabad, Telangana`,
        format: 'json',
        addressdetails: 1,
        limit: 8,
        countrycodes: 'in',
        viewbox: HYDERABAD_VIEWBOX,
        bounded: 0,
      },
      headers: {
        'User-Agent': 'CampusBusMate-Hyderabad/2.0',
      },
      timeout: 7000,
    });

    if (Array.isArray(response.data)) {
      return response.data.map((item) => {
        const addr = item.address || {};
        const shortName =
          item.name ||
          addr.suburb ||
          addr.neighbourhood ||
          addr.road ||
          item.display_name.split(',')[0];
        const area = addr.suburb || addr.neighbourhood || addr.city_district || addr.town || 'Hyderabad';
        return {
          placeId: String(item.place_id),
          name: shortName,
          area,
          displayName: item.display_name,
          address: item.display_name,
          latitude: Number(item.lat),
          longitude: Number(item.lon),
          provider: 'nominatim',
        };
      });
    }
    return [];
  } catch (err) {
    console.warn('[RoutingService] Nominatim geocode error:', err.message);
    return [];
  }
}

/**
 * Reverse geocode coordinates into a readable address & locality
 */
async function reverseGeocodeCoordinates(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  if (isGoogleMapsConfigured()) {
    try {
      const gResp = await axios.get('https://maps.googleapis.com/maps/api/geocode/json', {
        params: {
          latlng: `${lat},${lng}`,
          key: process.env.GOOGLE_MAPS_API_KEY,
        },
        timeout: 6000,
      });
      if (gResp.data.status === 'OK' && gResp.data.results?.length > 0) {
        const top = gResp.data.results[0];
        const comps = top.address_components || [];
        const locality =
          comps.find((c) => c.types.includes('sublocality_level_1') || c.types.includes('neighborhood'))?.long_name ||
          comps.find((c) => c.types.includes('locality'))?.long_name ||
          'Hyderabad';
        return {
          address: top.formatted_address,
          area: locality,
          name: comps[0]?.short_name || locality,
        };
      }
    } catch (e) {
      console.warn('[RoutingService] Google reverse geocode error:', e.message);
    }
  }

  try {
    const resp = await axios.get('https://nominatim.openstreetmap.org/reverse', {
      params: {
        lat,
        lon: lng,
        format: 'json',
        addressdetails: 1,
      },
      headers: {
        'User-Agent': 'CampusBusMate-Hyderabad/2.0',
      },
      timeout: 6000,
    });
    if (resp.data && resp.data.display_name) {
      const addr = resp.data.address || {};
      const area = addr.suburb || addr.neighbourhood || addr.city_district || addr.town || 'Hyderabad';
      const name = resp.data.name || addr.road || area;
      return {
        address: resp.data.display_name,
        area,
        name,
      };
    }
  } catch (e) {
    console.warn('[RoutingService] Nominatim reverse geocode error:', e.message);
  }
  return null;
}

/**
 * Calculate real street-network distance, duration, and path geometry between
 * student's GPS position and their bus stop for Walking, Bike, or Car.
 */
async function calculateStudentTravelEta({ originLat, originLng, destLat, destLng, mode = 'walking' }) {
  const normalizedMode = ['walking', 'bike', 'car'].includes(mode) ? mode : 'walking';
  const googleMode =
    normalizedMode === 'bike' ? 'bicycling' : normalizedMode === 'car' ? 'driving' : 'walking';
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}&destination=${destLat},${destLng}&travelmode=${googleMode}`;

  if (
    !Number.isFinite(Number(originLat)) ||
    !Number.isFinite(Number(originLng)) ||
    !Number.isFinite(Number(destLat)) ||
    !Number.isFinite(Number(destLng))
  ) {
    return { success: false, error: 'Valid origin and destination coordinates are required.', googleMapsUrl };
  }

  // Try Google Maps Directions API first if configured (includes live traffic for driving)
  if (isGoogleMapsConfigured()) {
    try {
      const gParams = {
        origin: `${originLat},${originLng}`,
        destination: `${destLat},${destLng}`,
        mode: googleMode,
        key: process.env.GOOGLE_MAPS_API_KEY,
      };
      if (googleMode === 'driving') {
        gParams.departure_time = 'now';
        gParams.traffic_model = 'best_guess';
      }

      const resp = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
        params: gParams,
        timeout: 9000,
      });

      if (resp.data.status === 'OK' && resp.data.routes?.length > 0) {
        const leg = resp.data.routes[0].legs?.[0];
        const durationSec = leg?.duration_in_traffic?.value || leg?.duration?.value;
        const distanceMeters = leg?.distance?.value;
        const geometry = [];
        for (const step of leg?.steps || []) {
          if (step.polyline?.points) {
            geometry.push(...decodeGooglePolyline(step.polyline.points));
          }
        }

        if (Number.isFinite(distanceMeters) && Number.isFinite(durationSec)) {
          return {
            success: true,
            mode: normalizedMode,
            provider: 'google_directions',
            trafficAware: Boolean(leg?.duration_in_traffic?.value),
            distanceMeters: Math.round(distanceMeters),
            durationSeconds: Math.round(durationSec),
            durationMinutes: Math.max(1, Math.round(durationSec / 60)),
            geometry,
            googleMapsUrl,
          };
        }
      }
    } catch (err) {
      console.warn('[RoutingService] Google travel mode routing unavailable:', err.message);
    }
  }

  // FOSSGIS OSRM dedicated per-mode graphs (routed-foot, routed-bike, routed-car)
  const osrmEndpoints =
    normalizedMode === 'walking'
      ? [`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${originLng},${originLat};${destLng},${destLat}`]
      : normalizedMode === 'bike'
      ? [`https://routing.openstreetmap.de/routed-bike/route/v1/driving/${originLng},${originLat};${destLng},${destLat}`]
      : [
          `https://routing.openstreetmap.de/routed-car/route/v1/driving/${originLng},${originLat};${destLng},${destLat}`,
          `https://router.project-osrm.org/route/v1/driving/${originLng},${originLat};${destLng},${destLat}`,
        ];

  for (const endpoint of osrmEndpoints) {
    try {
      const resp = await axios.get(endpoint, {
        params: { overview: 'full', geometries: 'geojson' },
        timeout: 9000,
      });
      if (resp.data?.code === 'Ok' && resp.data.routes?.length > 0) {
        const route = resp.data.routes[0];
        const distanceMeters = Math.round(route.distance || 0);
        const durationSeconds = Math.max(1, Math.round(route.duration || 60));
        const geometry = (route.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
        return {
          success: true,
          mode: normalizedMode,
          provider: endpoint.includes('openstreetmap.de') ? `osrm_${normalizedMode}` : 'osrm_driving',
          trafficAware: false,
          distanceMeters,
          durationSeconds,
          durationMinutes: Math.max(1, Math.round(durationSeconds / 60)),
          geometry,
          googleMapsUrl,
        };
      }
    } catch (err) {
      console.warn(`[RoutingService] Mode ${normalizedMode} endpoint error:`, err.message);
    }
  }

  return {
    success: false,
    mode: normalizedMode,
    error: 'Street routing service is temporarily unavailable for the selected travel mode.',
    googleMapsUrl,
  };
}

module.exports = {
  calculateRoadRoute,
  calculateStudentTravelEta,
  alignStopsToMainRoadAndDirections,
  snapCoordinateToRoad,
  calculateBearingDeg,
  geocodeHyderabadPlace,
  reverseGeocodeCoordinates,
  isGoogleMapsConfigured,
};
