/**
 * Timezone-safe daily schedule & directional route sequence helpers.
 * Uses configured APP_TIMEZONE (default Asia/Kolkata) and never promotes today's
 * departed bus onto tomorrow's schedule.
 */

const { calculateDistanceMeters } = require('../services/geoService');

const DEFAULT_TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';

function getLocalDateParts(now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute);
  const second = Number(map.second);

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

/**
 * Determine timezone offset (in minutes east of UTC) at a given Date
 */
function getTimeZoneOffsetMinutes(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzDate = new Date(date.toLocaleString('en-US', { timeZone }));
  return Math.round((tzDate.getTime() - utcDate.getTime()) / 60000);
}

/**
 * Convert local calendar date + HH:MM in configured timezone to UTC Date
 */
function localWallTimeToDate(now = new Date(), hours = 0, minutes = 0, seconds = 0, timeZone = DEFAULT_TIMEZONE) {
  const parts = getLocalDateParts(now, timeZone);
  const offsetMin = getTimeZoneOffsetMinutes(now, timeZone);
  const utcMs =
    Date.UTC(parts.year, parts.month - 1, parts.day, hours, minutes, seconds, 0) - offsetMin * 60000;
  return new Date(utcMs);
}

function getLocalStartOfDay(now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  return localWallTimeToDate(now, 0, 0, 0, timeZone);
}

function parseClockTimeMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function parseScheduleDateToday(timeStr, offsetMinutes = 0, now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const baseMins = parseClockTimeMinutes(timeStr);
  if (baseMins === null) return null;
  const totalMins = baseMins + (Number(offsetMinutes) || 0);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  return localWallTimeToDate(now, h, m, 0, timeZone);
}

function isCollegeStop(stopDoc, collegeObj, routeDoc) {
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
    const dist = calculateDistanceMeters(
      stopDoc.latitude,
      stopDoc.longitude,
      collegeObj.latitude,
      collegeObj.longitude
    );
    if (dist <= 450) return true;
  }

  if (routeDoc?.startingLocation && String(routeDoc.startingLocation).trim().toUpperCase() === stopName) {
    const startUpper = String(routeDoc.startingLocation).toUpperCase();
    if (colCode && startUpper.includes(colCode)) return true;
  }
  return false;
}

/**
 * Inspect whether a route's stored array runs college_to_stops vs stops_to_college
 */
function detectStoredRouteDirection(route, collegeObj = null) {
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
  const colName = String(college?.collegeName || '').toUpperCase();

  if ((colCode && startStr.includes(colCode)) || (colName && startStr.includes(colName.split(' ')[0]))) {
    return 'college_to_stops';
  }
  if ((colCode && destStr.includes(colCode)) || (colName && destStr.includes(colName.split(' ')[0]))) {
    return 'stops_to_college';
  }

  return 'stops_to_college';
}

/**
 * Return stops, geometry, and leg arrays ordered consistently for the requested travel direction:
 * 'stops_to_college' -> stops first, College final destination
 * 'college_to_stops' -> College first, stops in travel sequence
 */
function getOrderedRouteSequence(route, travelDirection = 'stops_to_college', collegeObj = null) {
  if (!route) return { stops: [], roadGeometry: [], legDistances: [], legDurations: [], direction: 'onward' };

  const storedDirection = detectStoredRouteDirection(route, collegeObj);
  const stopsAsc = (route.stops || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const needsReverse = travelDirection !== storedDirection;

  const baseGeom = Array.isArray(route.roadGeometry) ? route.roadGeometry : [];
  const retGeom = Array.isArray(route.returnRoadGeometry) && route.returnRoadGeometry.length >= 2
    ? route.returnRoadGeometry
    : baseGeom.slice().reverse();

  const rawStops = needsReverse ? stopsAsc.slice().reverse() : stopsAsc;
  const totalStops = rawStops.length;

  const stops = rawStops.map((entry, idx) => {
    const st = entry.stop || entry;
    const dirCoords =
      travelDirection === 'college_to_stops'
        ? st.returnCoordinates?.latitude
          ? st.returnCoordinates
          : st
        : st.onwardCoordinates?.latitude
        ? st.onwardCoordinates
        : st;

    const origOrder = entry.order || idx + 1;
    return {
      ...entry,
      order: idx + 1,
      originalOrder: origOrder,
      stop: st
        ? {
            ...st,
            effectiveLatitude: dirCoords.latitude ?? st.latitude,
            effectiveLongitude: dirCoords.longitude ?? st.longitude,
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

  const startStopName = stops[0]?.stop?.name || (needsReverse ? route.destination : route.startingLocation);
  const endStopName = stops[totalStops - 1]?.stop?.name || (needsReverse ? route.startingLocation : route.destination);

  return {
    travelDirection,
    storedDirection,
    needsReverse,
    directionMode: needsReverse ? 'return' : 'onward',
    stops,
    roadGeometry,
    legDistances,
    legDurations,
    startingLocation: startStopName || '',
    destination: endStopName || '',
  };
}

/**
 * Evaluate today's departure status for a route/bus/stop without rolling over to tomorrow.
 */
function evaluateDailyScheduleStatus({
  route,
  todayTrips = [],
  activeTrip = null,
  targetStopId = null,
  direction = null, // optional override: 'stops_to_college' | 'college_to_stops'
  now = new Date(),
  timeZone = DEFAULT_TIMEZONE,
}) {
  const localParts = getLocalDateParts(now, timeZone);

  // Determine effective period if caller did not explicitly choose
  const eveningMins = parseClockTimeMinutes(route?.eveningDepartureTime) ?? 16 * 60 + 35;
  const morningMins = parseClockTimeMinutes(route?.morningPickupTime) ?? 8 * 60;

  let activePeriod;
  if (activeTrip) {
    activePeriod = activeTrip.tripType === 'evening_drop' ? 'evening' : 'morning';
  } else if (direction === 'college_to_stops') {
    activePeriod = 'evening';
  } else if (direction === 'stops_to_college') {
    activePeriod = 'morning';
  } else {
    // Evening schedule window applies once closer to afternoon pickup (~12:30 PM+)
    activePeriod = localParts.minutesSinceMidnight >= 12 * 60 + 30 ? 'evening' : 'morning';
  }

  const travelDirection = activePeriod === 'evening' ? 'college_to_stops' : 'stops_to_college';
  const seq = getOrderedRouteSequence(route, travelDirection);

  let stopOffset = 0;
  if (seq.stops.length > 0) {
    const idx = targetStopId
      ? seq.stops.findIndex((s) => String(s.stop?._id || s.stop) === String(targetStopId))
      : 0;
    const safeIdx = idx >= 0 ? idx : 0;
    stopOffset = seq.stops[safeIdx]?.scheduledTimeOffsetMinutes ?? safeIdx * 4;
    // For reversed sequences where offsets were stored ascending, approximate cumulative leg durations if needed
    if (seq.needsReverse && Array.isArray(seq.legDurations) && seq.legDurations.length >= safeIdx && safeIdx > 0) {
      stopOffset = seq.legDurations.slice(0, safeIdx).reduce((a, b) => a + (Number(b) || 0), 0);
    } else if (seq.needsReverse) {
      stopOffset = safeIdx * 4;
    }
  }

  const morningStopScheduledAt = parseScheduleDateToday(
    route?.morningPickupTime || '8:00 AM',
    activePeriod === 'morning' ? stopOffset : 0,
    now,
    timeZone
  );
  const eveningStopScheduledAt = parseScheduleDateToday(
    route?.eveningDepartureTime || '4:35 PM',
    activePeriod === 'evening' ? stopOffset : 0,
    now,
    timeZone
  );
  const morningRouteStartAt = parseScheduleDateToday(route?.morningPickupTime || '8:00 AM', 0, now, timeZone);
  const eveningRouteStartAt = parseScheduleDateToday(route?.eveningDepartureTime || '4:35 PM', 0, now, timeZone);

  const morningCompletedToday = todayTrips.some(
    (t) => t.tripType === 'morning_pickup' && t.status === 'completed'
  );
  const eveningCompletedToday = todayTrips.some(
    (t) => t.tripType === 'evening_drop' && t.status === 'completed'
  );

  const targetScheduledAt = activePeriod === 'evening' ? eveningStopScheduledAt : morningStopScheduledAt;
  const routeScheduledStartAt = activePeriod === 'evening' ? eveningRouteStartAt : morningRouteStartAt;
  const completedTodayForPeriod = activePeriod === 'evening' ? eveningCompletedToday : morningCompletedToday;

  // Determine departure state for the selected period on TODAY's local calendar date
  let status = 'scheduled';
  let label = 'Scheduled Today';
  let busDeparted = false;

  if (activeTrip && ['in_progress', 'delayed'].includes(activeTrip.status)) {
    status = activeTrip.status;
    label = activeTrip.status === 'delayed' ? `Delayed (+${activeTrip.delayMinutes || 0}m)` : 'Trip In Progress';

    // Check if active bus has already passed the student's target stop
    if (targetStopId && seq.stops.length > 0 && Number.isFinite(activeTrip.currentStopIndex)) {
      const targetOrderIdx = seq.stops.findIndex(
        (s) => String(s.stop?._id || s.stop) === String(targetStopId)
      );
      if (targetOrderIdx >= 0 && activeTrip.currentStopIndex > targetOrderIdx) {
        status = 'departed_stop';
        label = 'Bus Already Departed';
        busDeparted = true;
      }
    }
  } else if (completedTodayForPeriod) {
    status = 'departed';
    label = 'Bus Already Departed';
    busDeparted = true;
  } else if (targetScheduledAt && now.getTime() > targetScheduledAt.getTime() + 2 * 60000) {
    // Today's scheduled departure at this stop has already passed
    status = 'departed';
    label = 'Bus Already Departed';
    busDeparted = true;
  }

  return {
    localDate: localParts.dateKey,
    timeZone,
    activePeriod,
    travelDirection,
    status,
    label,
    busDeparted,
    morningPickupTime: route?.morningPickupTime || '8:00 AM',
    eveningDepartureTime: route?.eveningDepartureTime || '4:35 PM',
    morningRouteStartIso: morningRouteStartAt ? morningRouteStartAt.toISOString() : null,
    eveningRouteStartIso: eveningRouteStartAt ? eveningRouteStartAt.toISOString() : null,
    scheduledRouteStartIso: routeScheduledStartAt ? routeScheduledStartAt.toISOString() : null,
    scheduledStopArrivalIso: targetScheduledAt ? targetScheduledAt.toISOString() : null,
    morningDepartedToday:
      morningCompletedToday ||
      (morningStopScheduledAt && now.getTime() > morningStopScheduledAt.getTime() + 2 * 60000),
    eveningDepartedToday:
      eveningCompletedToday ||
      (eveningStopScheduledAt && now.getTime() > eveningStopScheduledAt.getTime() + 2 * 60000),
    completedTodayCount: todayTrips.filter((t) => t.status === 'completed').length,
  };
}

module.exports = {
  DEFAULT_TIMEZONE,
  getLocalDateParts,
  getLocalStartOfDay,
  parseClockTimeMinutes,
  parseScheduleDateToday,
  detectStoredRouteDirection,
  getOrderedRouteSequence,
  evaluateDailyScheduleStatus,
};
