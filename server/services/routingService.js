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
 */
async function calculateRoadRoute(waypoints = []) {
  const validPoints = waypoints.filter(
    (p) =>
      p &&
      Number.isFinite(p.latitude) &&
      Number.isFinite(p.longitude) &&
      p.latitude >= -90 &&
      p.latitude <= 90 &&
      p.longitude >= -180 &&
      p.longitude <= 180
  );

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
        const legDurations = legs.map((l) => Math.max(1, Math.round((l.duration?.value || 60) / 60)));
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

  // OSRM fallback
  try {
    const coordinates = validPoints.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const radiuses = validPoints.map(() => '50').join(';');
    const bearings = validPoints
      .map((p) => (Number.isFinite(p.bearing) && p.bearing >= 0 && p.bearing <= 360 ? `${p.bearing},45` : ''))
      .join(';');

    const params = {
      overview: 'full',
      geometries: 'geojson',
      steps: true,
      continue_straight: 'true',
      radiuses,
    };

    if (validPoints.some((p) => Number.isFinite(p.bearing))) {
      params.bearings = bearings;
    }

    const response = await axios.get(`https://router.project-osrm.org/route/v1/driving/${coordinates}`, {
      params,
      timeout: 20000,
    });

    if (response.data.code !== 'Ok' || !response.data.routes?.length) {
      return {
        success: false,
        error: response.data.message || 'No suitable road route found.',
        roadGeometry: [],
      };
    }

    const route = response.data.routes[0];
    const roadGeometry = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
    const legs = route.legs || [];
    const legDistances = legs.map((l) => Math.round(l.distance || 0));
    const legDurations = legs.map((l) => Math.max(1, Math.round((l.duration || 60) / 60)));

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
      roadGeometry,
      distanceKm: Math.round(route.distance / 100) / 10,
      estimatedDurationMinutes: Math.max(1, Math.round(route.duration / 60)),
      legDistances,
      legDurations,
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

module.exports = {
  calculateRoadRoute,
  geocodeHyderabadPlace,
  reverseGeocodeCoordinates,
  isGoogleMapsConfigured,
};
