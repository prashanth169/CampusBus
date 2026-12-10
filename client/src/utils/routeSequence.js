function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function isCollegeStop(stopDoc, collegeObj, routeDoc) {
  if (!stopDoc) return false;
  const stopName = String(stopDoc.name || '').trim().toUpperCase();
  const colCode = String(collegeObj?.code || '').trim().toUpperCase();
  const colName = String(collegeObj?.collegeName || '').trim().toUpperCase();

  if (colCode && (stopName === colCode || stopName.includes(colCode))) return true;
  if (colName && (stopName.includes(colName) || (colName.includes('VASAVI') && stopName.includes('VCE')))) {
    return true;
  }
  if (stopName === 'VCE' || stopName === 'CBIT' || stopName.includes('CAMPUS MAIN')) return true;

  if (
    Number.isFinite(collegeObj?.latitude) &&
    Number.isFinite(collegeObj?.longitude) &&
    Number.isFinite(stopDoc.latitude) &&
    Number.isFinite(stopDoc.longitude)
  ) {
    if (haversineMeters(stopDoc.latitude, stopDoc.longitude, collegeObj.latitude, collegeObj.longitude) <= 450) {
      return true;
    }
  }

  if (routeDoc?.startingLocation && String(routeDoc.startingLocation).trim().toUpperCase() === stopName) {
    const startUpper = String(routeDoc.startingLocation).toUpperCase();
    if (colCode && startUpper.includes(colCode)) return true;
  }
  return false;
}

export function detectStoredRouteDirection(route, collegeObj = null) {
  const college = collegeObj || (typeof route?.collegeId === 'object' ? route.collegeId : null);
  const stopsAsc = (route?.stops || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (stopsAsc.length < 2) return 'stops_to_college';

  const firstStop = stopsAsc[0].stop || stopsAsc[0];
  const lastStop = stopsAsc[stopsAsc.length - 1].stop || stopsAsc[stopsAsc.length - 1];

  const firstIsCollege = isCollegeStop(firstStop, college, route);
  const lastIsCollege = isCollegeStop(lastStop, college, route);

  if (firstIsCollege && !lastIsCollege) return 'college_to_stops';
  if (lastIsCollege && !firstIsCollege) return 'stops_to_college';

  const startStr = String(route?.startingLocation || '').toUpperCase();
  const destStr = String(route?.destination || '').toUpperCase();
  const colCode = String(college?.code || '').toUpperCase();
  const colFirstWord = String(college?.collegeName || '').toUpperCase().split(' ')[0];

  if ((colCode && startStr.includes(colCode)) || (colFirstWord && startStr.includes(colFirstWord))) {
    return 'college_to_stops';
  }
  if ((colCode && destStr.includes(colCode)) || (colFirstWord && destStr.includes(colFirstWord))) {
    return 'stops_to_college';
  }
  return 'stops_to_college';
}

/**
 * Return stops, roadGeometry, leg distances/durations, and start/end labels ordered
 * strictly according to actual bus travel direction:
 * - 'stops_to_college': Stops -> College (College final destination)
 * - 'college_to_stops': College -> Stops (College first location)
 */
export function getOrderedRouteSequence(route, travelDirection = 'stops_to_college', collegeObj = null) {
  if (!route) {
    return {
      travelDirection,
      storedDirection: 'stops_to_college',
      needsReverse: false,
      stops: [],
      roadGeometry: [],
      legDistances: [],
      legDurations: [],
      startingLocation: '',
      destination: '',
    };
  }

  const storedDirection = detectStoredRouteDirection(route, collegeObj);
  const stopsAsc = (route.stops || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const needsReverse = travelDirection !== storedDirection;

  const baseGeom = Array.isArray(route.roadGeometry) ? route.roadGeometry : [];
  const retGeom =
    Array.isArray(route.returnRoadGeometry) && route.returnRoadGeometry.length >= 2
      ? route.returnRoadGeometry
      : baseGeom.slice().reverse();

  const rawStops = needsReverse ? stopsAsc.slice().reverse() : stopsAsc;

  const stops = rawStops.map((entry, idx) => {
    const st = entry.stop || entry;
    const dirCoords =
      travelDirection === 'college_to_stops'
        ? st?.returnCoordinates?.latitude
          ? st.returnCoordinates
          : st
        : st?.onwardCoordinates?.latitude
        ? st.onwardCoordinates
        : st;

    const effectiveLat = dirCoords?.latitude ?? st?.latitude;
    const effectiveLng = dirCoords?.longitude ?? st?.longitude;

    return {
      ...entry,
      order: idx + 1,
      originalOrder: entry.order ?? idx + 1,
      stop: st
        ? {
            ...st,
            latitude: effectiveLat,
            longitude: effectiveLng,
          }
        : st,
    };
  });

  const roadGeometry = needsReverse ? retGeom : baseGeom;
  const legDistances = needsReverse
    ? route.returnLegDistances?.length
      ? route.returnLegDistances
      : (route.legDistances || []).slice().reverse()
    : route.legDistances || [];
  const legDurations = needsReverse
    ? route.returnLegDurations?.length
      ? route.returnLegDurations
      : (route.legDurations || []).slice().reverse()
    : route.legDurations || [];

  const firstStopName = stops[0]?.stop?.name || (needsReverse ? route.destination : route.startingLocation);
  const lastStopName = stops[stops.length - 1]?.stop?.name || (needsReverse ? route.startingLocation : route.destination);

  return {
    travelDirection,
    storedDirection,
    needsReverse,
    stops,
    roadGeometry,
    legDistances,
    legDurations,
    startingLocation: firstStopName || '',
    destination: lastStopName || '',
  };
}

export function getDefaultTravelDirection(activeTrip = null, now = new Date()) {
  if (activeTrip?.tripType === 'evening_drop') return 'college_to_stops';
  if (activeTrip?.tripType === 'morning_pickup') return 'stops_to_college';
  const mins = now.getHours() * 60 + now.getMinutes();
  return mins >= 12 * 60 + 30 ? 'college_to_stops' : 'stops_to_college';
}

export function formatHhMmSs(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
