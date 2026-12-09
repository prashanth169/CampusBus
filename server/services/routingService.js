const axios = require('axios');

const HYDERABAD_VIEWBOX = '78.15,17.65,78.75,17.15'; // West,North,East,South

const isGoogleMapsConfigured = () => {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  return (
    !!key &&
    !key.includes('YOUR_GOOGLE_MAPS_API_KEY') &&
    !key.includes('placeholder') &&
    key.trim().length > 15
  );
};

/**
 * Decode Google encoded polyline string into [[lat, lng], ...]
 */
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
 * Calculate driving road path through consecutive waypoints.
 * Never returns straight-line fallbacks; returns { success: false, error } on failure.
 *
 * @param {Array<{latitude: number, longitude: number, name?: string}>} waypoints
 */
async function calculateRoadRoute(waypoints = []) {
  const validPoints = waypoints.filter(
    (p) => p && typeof p.latitude === 'number' && typeof p.longitude === 'number'
  );

  if (validPoints.length < 2) {
    return {
      success: false,
      error: 'At least 2 stops with valid coordinates are required to calculate a driving route.',
      roadGeometry: [],
    };
  }

  // 1. Try Google Maps Directions API if valid key is configured
  if (isGoogleMapsConfigured()) {
    try {
      const origin = `${validPoints[0].latitude},${validPoints[0].longitude}`;
      const destination = `${validPoints[validPoints.length - 1].latitude},${validPoints[validPoints.length - 1].longitude}`;
      const middle = validPoints.slice(1, -1).map((p) => `${p.latitude},${p.longitude}`);

      const params = {
        origin,
        destination,
        mode: 'driving',
        key: process.env.GOOGLE_MAPS_API_KEY,
      };
      if (middle.length > 0) {
        params.waypoints = middle.join('|');
      }

      const resp = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
        params,
        timeout: 10000,
      });

      if (resp.data.status === 'OK' && resp.data.routes?.length > 0) {
        const gRoute = resp.data.routes[0];
        const legs = gRoute.legs || [];
        const legDistances = legs.map((l) => l.distance?.value || 0);
        const legDurations = legs.map((l) => Math.max(1, Math.round((l.duration?.value || 60) / 60)));

        // Concatenate detailed step polylines so road curves are accurate
        const roadGeometry = [];
        for (const leg of legs) {
          for (const step of leg.steps || []) {
            if (step.polyline?.points) {
              const decoded = decodeGooglePolyline(step.polyline.points);
              roadGeometry.push(...decoded);
            }
          }
        }

        const totalMeters = legDistances.reduce((a, b) => a + b, 0);
        const totalMinutes = legDurations.reduce((a, b) => a + b, 0);

        if (roadGeometry.length >= 2) {
          return {
            success: true,
            provider: 'google_directions',
            roadGeometry,
            distanceKm: Math.round((totalMeters / 1000) * 10) / 10,
            estimatedDurationMinutes: totalMinutes,
            legDistances,
            legDurations,
          };
        }
      }
      console.warn('[RoutingService] Google Directions returned:', resp.data.status, '- falling back to OSRM.');
    } catch (gErr) {
      console.warn('[RoutingService] Google Directions error:', gErr.message, '- falling back to OSRM.');
    }
  }

  // 2. OSRM Driving Route API (OpenStreetMap road network)
  try {
    // OSRM handles up to ~100 waypoints per request cleanly; our max route has 23 stops.
    const coordStr = validPoints.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=false`;

    const response = await axios.get(osrmUrl, { timeout: 12000 });
    if (response.data && response.data.code === 'Ok' && response.data.routes?.length > 0) {
      const osrmRoute = response.data.routes[0];
      // GeoJSON coordinates are [lng, lat] -> convert to [lat, lng] for Leaflet
      const roadGeometry = (osrmRoute.geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);
      const legs = osrmRoute.legs || [];
      const legDistances = legs.map((l) => Math.round(l.distance || 0));
      const legDurations = legs.map((l) => Math.max(1, Math.round((l.duration || 60) / 60)));

      if (roadGeometry.length < 2) {
        return {
          success: false,
          error: 'OSRM returned empty road geometry for the given stop sequence.',
          roadGeometry: [],
        };
      }

      return {
        success: true,
        provider: 'osrm',
        roadGeometry,
        distanceKm: Math.round((osrmRoute.distance / 1000) * 10) / 10,
        estimatedDurationMinutes: Math.max(1, Math.round(osrmRoute.duration / 60)),
        legDistances,
        legDurations,
      };
    }

    return {
      success: false,
      error: `Unable to calculate road driving path (${response.data?.message || response.data?.code || 'No road found'}).`,
      roadGeometry: [],
    };
  } catch (err) {
    return {
      success: false,
      error: `Road routing service unreachable or failed to calculate segment: ${err.message}`,
      roadGeometry: [],
    };
  }
}

/**
 * Geocode a place search query bounded strictly to Hyderabad, Telangana, India.
 * Returns normalized suggestions for the Location Picker.
 */
async function geocodeHyderabadPlace(query) {
  if (!query || !query.trim()) return [];
  const trimmed = query.trim();

  try {
    const response = await axios.get('https://nominatim.openstreetmap.org/search', {
      params: {
        q: trimmed.toLowerCase().includes('hyderabad') ? trimmed : `${trimmed}, Hyderabad, Telangana`,
        format: 'json',
        addressdetails: 1,
        limit: 8,
        countrycodes: 'in',
        viewbox: HYDERABAD_VIEWBOX,
        bounded: 1,
      },
      headers: {
        'User-Agent': 'CampusBus-VasaviCollegeHyderabad/1.0',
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
          latitude: Number(item.lat),
          longitude: Number(item.lon),
        };
      });
    }
    return [];
  } catch (err) {
    console.warn('[RoutingService] Nominatim geocode error:', err.message);
    return [];
  }
}

module.exports = {
  calculateRoadRoute,
  geocodeHyderabadPlace,
  isGoogleMapsConfigured,
};
