/**
 * Timezone-safe daily schedule, 7-day calendar strip, and directional route sequence helpers.
 * Uses configured APP_TIMEZONE (default Asia/Kolkata) strictly.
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
    weekday: 'short',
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
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekdayShort: map.weekday || '',
    dayOfWeek: weekdayMap[map.weekday] ?? new Date(year, month - 1, day).getDay(),
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    minutesSinceMidnight: hour * 60 + minute,
  };
}

function getTimeZoneOffsetMinutes(date = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const utcDate = new Date(date.toLocaleString('en-US', { timeZone: 'UTC' }));
  const tzDate = new Date(date.toLocaleString('en-US', { timeZone }));
  return Math.round((tzDate.getTime() - utcDate.getTime()) / 60000);
}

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

/**
 * Return today + next 6 days in configured Indian local timezone (Asia/Kolkata)
 */
function getNextSevenDates(now = new Date(), timeZone = DEFAULT_TIMEZONE) {
  const todayStart = getLocalStartOfDay(now, timeZone);
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(todayStart.getTime() + i * 86400000 + 6 * 3600000); // safely mid-morning of each IST day
    const parts = getLocalDateParts(dt, timeZone);
    days.push({
      dateKey: parts.dateKey,
      dayNumber: parts.day,
      month: parts.month,
      year: parts.year,
      weekdayShort: parts.weekdayShort,
      dayOfWeek: parts.dayOfWeek,
      isToday: i === 0,
      label: i === 0 ? 'Today' : parts.weekdayShort,
    });
  }
  return days;
}

function formatMinutesTo12h(totalMinutes) {
  const mins = Math.max(0, Math.min(1439, Math.round(Number(totalMinutes) || 0)));
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const meridiem = h24 >= 12 ? 'PM' : 'AM';
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  return `${h12}:${String(m).padStart(2, '0')} ${meridiem}`;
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
  const baseMins =
    typeof timeStr === 'number' && Number.isFinite(timeStr) ? timeStr : parseClockTimeMinutes(timeStr);
  if (baseMins === null) return null;
  const totalMins = Math.max(0, Math.min(1439, baseMins + (Number(offsetMinutes) || 0)));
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

function detectStoredRouteDirection(route, collegeObj = null) {
  const college = collegeObj || (typeof route?.collegeId === 'object' ? route.collegeId : null);
  const stopsAsc = (route?.stops || [])
    .filter((s) => s && (s.stop || s.name))
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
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

function getOrderedRouteSequence(route, travelDirection = 'stops_to_college', collegeObj = null) {
  if (!route) return { stops: [], roadGeometry: [], legDistances: [], legDurations: [], direction: 'onward' };

  const storedDirection = detectStoredRouteDirection(route, collegeObj);
  const stopsAsc = (route.stops || [])
    .filter((entry) => entry && entry.stop && typeof entry.stop === 'object')
    .slice()
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const needsReverse = travelDirection !== storedDirection;

  const baseGeom = Array.isArray(route.roadGeometry) ? route.roadGeometry : [];
  const retGeom =
    Array.isArray(route.returnRoadGeometry) && route.returnRoadGeometry.length >= 2
      ? route.returnRoadGeometry
      : baseGeom.slice().reverse();

  const rawStops = needsReverse ? stopsAsc.slice().reverse() : stopsAsc;
  const totalStops = rawStops.length;

  const stops = rawStops.map((entry, idx) => {
    const st = entry.stop;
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
 * Evaluate today's departure status accurately without ever substituting tomorrow's schedule for today's departed bus.
 */
function evaluateDailyScheduleStatus({
  route,
  scheduleDoc = null,
  todayTrips = [],
  activeTrip = null,
  targetStopId = null,
  direction = null,
  period = null,
  now = new Date(),
  timeZone = DEFAULT_TIMEZONE,
}) {
  const localParts = getLocalDateParts(now, timeZone);

  let activePeriod;
  if (period === 'morning' || period === 'evening') {
    activePeriod = period;
  } else if (activeTrip) {
    activePeriod = activeTrip.tripType === 'evening_drop' ? 'evening' : 'morning';
  } else if (direction === 'college_to_stops') {
    activePeriod = 'evening';
  } else if (direction === 'stops_to_college') {
    activePeriod = 'morning';
  } else {
    activePeriod = localParts.minutesSinceMidnight >= 12 * 60 + 30 ? 'evening' : 'morning';
  }

  const travelDirection =
    scheduleDoc?.direction ||
    (activePeriod === 'evening' ? 'college_to_stops' : 'stops_to_college');

  const seq = getOrderedRouteSequence(route, travelDirection);

  let stopArrivalMins = null;
  if (scheduleDoc?.stopTimings?.length > 0) {
    const matched = targetStopId
      ? scheduleDoc.stopTimings.find((st) => String(st.stop?._id || st.stop) === String(targetStopId))
      : scheduleDoc.stopTimings[0];
    if (matched && Number.isFinite(matched.arrivalMinutes)) {
      stopArrivalMins = matched.arrivalMinutes;
    }
  }

  const depMins = Number.isFinite(scheduleDoc?.departureMinutes)
    ? scheduleDoc.departureMinutes
    : parseClockTimeMinutes(
        activePeriod === 'evening'
          ? route?.eveningDepartureTime || '4:35 PM'
          : route?.morningPickupTime || '8:00 AM'
      );

  if (stopArrivalMins === null) {
    const idx = targetStopId
      ? seq.stops.findIndex((s) => String(s.stop?._id || s.stop) === String(targetStopId))
      : 0;
    const safeIdx = idx >= 0 ? idx : 0;
    let offset = seq.stops[safeIdx]?.scheduledTimeOffsetMinutes ?? safeIdx * 4;
    if (seq.needsReverse && Array.isArray(seq.legDurations) && seq.legDurations.length >= safeIdx && safeIdx > 0) {
      offset = seq.legDurations.slice(0, safeIdx).reduce((a, b) => a + (Number(b) || 0), 0);
    } else if (seq.needsReverse) {
      offset = safeIdx * 4;
    }
    stopArrivalMins = depMins !== null ? Math.min(1439, depMins + offset) : null;
  }

  const targetScheduledAt = stopArrivalMins !== null ? parseScheduleDateToday(stopArrivalMins, 0, now, timeZone) : null;
  const routeScheduledStartAt = depMins !== null ? parseScheduleDateToday(depMins, 0, now, timeZone) : null;

  const expectedTripType = activePeriod === 'evening' ? 'evening_drop' : 'morning_pickup';
  const completedTodayForPeriod = todayTrips.some(
    (t) => t.tripType === expectedTripType && t.status === 'completed'
  );
  const cancelledTodayForPeriod = todayTrips.some(
    (t) => t.tripType === expectedTripType && t.status === 'cancelled'
  );

  const periodActiveTrip =
    activeTrip && activeTrip.tripType === expectedTripType ? activeTrip : null;

  let status = 'upcoming';
  let label =
    depMins !== null
      ? `Bus will leave at ${formatMinutesTo12h(depMins)}`
      : 'Scheduled Today';
  let busDeparted = false;

  if (periodActiveTrip && ['in_progress', 'delayed'].includes(periodActiveTrip.status)) {
    status = periodActiveTrip.status;
    label =
      periodActiveTrip.status === 'delayed'
        ? `Delayed (+${periodActiveTrip.delayMinutes || 0}m)`
        : 'Trip Started';

    if (targetStopId && seq.stops.length > 0 && Number.isFinite(periodActiveTrip.currentStopIndex)) {
      const targetOrderIdx = seq.stops.findIndex(
        (s) => String(s.stop?._id || s.stop) === String(targetStopId)
      );
      if (targetOrderIdx >= 0 && periodActiveTrip.currentStopIndex > targetOrderIdx + 1) {
        status = 'departed_stop';
        label = 'Bus Left';
        busDeparted = true;
      }
    }
  } else if (cancelledTodayForPeriod) {
    status = 'cancelled';
    label = 'Trip Cancelled Today';
    busDeparted = true;
  } else if (completedTodayForPeriod) {
    status = 'completed';
    label = 'Bus Left';
    busDeparted = true;
  } else if (targetScheduledAt && now.getTime() > targetScheduledAt.getTime() + 2 * 60000) {
    status = 'departed';
    label = 'Bus Left';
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
    scheduledDepartureFormatted: depMins !== null ? formatMinutesTo12h(depMins) : '—',
    scheduledStopArrivalFormatted: stopArrivalMins !== null ? formatMinutesTo12h(stopArrivalMins) : '—',
    scheduledRouteStartIso: routeScheduledStartAt ? routeScheduledStartAt.toISOString() : null,
    scheduledStopArrivalIso: targetScheduledAt ? targetScheduledAt.toISOString() : null,
    completedTodayCount: todayTrips.filter((t) => t.status === 'completed').length,
  };
}

module.exports = {
  DEFAULT_TIMEZONE,
  getLocalDateParts,
  getLocalStartOfDay,
  getNextSevenDates,
  formatMinutesTo12h,
  parseClockTimeMinutes,
  parseScheduleDateToday,
  detectStoredRouteDirection,
  getOrderedRouteSequence,
  evaluateDailyScheduleStatus,
};
