const BusSchedule = require('../models/BusSchedule');
const Bus = require('../models/Bus');
const Route = require('../models/Route');
const College = require('../models/College');
const Trip = require('../models/Trip');
const { resolveAdminCollegeScope, assertCollegeAccess } = require('../middleware/auth');
const { computeLiveTripProgress } = require('../services/tripProgressHelper');
const {
  parseClockTimeMinutes,
  getOrderedRouteSequence,
  getLocalDateParts,
  getLocalStartOfDay,
  getNextSevenDates,
  formatMinutesTo12h,
} = require('../utils/scheduleUtils');

function resolveMinutes(inputMinutes, inputTimeString) {
  if (inputMinutes !== undefined && inputMinutes !== null && Number.isFinite(Number(inputMinutes))) {
    const val = Math.round(Number(inputMinutes));
    if (val >= 0 && val <= 1439) return val;
    return null;
  }
  if (inputTimeString) {
    return parseClockTimeMinutes(String(inputTimeString));
  }
  return null;
}

/**
 * List schedules scoped by college (plus optional derived defaults when routeId/busId given)
 * GET /api/schedules?collegeId=...&routeId=...&busId=...
 */
exports.getSchedules = async (req, res) => {
  try {
    const { collegeId: qCollegeId, routeId, busId, direction, tripPeriod } = req.query;
    const query = {};

    if (req.user?.role === 'admin') {
      const scopeCollegeId = resolveAdminCollegeScope(req);
      if (!scopeCollegeId) {
        return res.status(403).json({ success: false, message: 'Admin account is not linked to a college.' });
      }
      query.collegeId = scopeCollegeId;
    } else if (req.user?.role === 'student' || req.user?.role === 'driver') {
      if (!req.user.collegeId) {
        return res.status(403).json({ success: false, message: 'Your account is not linked to a college.' });
      }
      if (qCollegeId && String(qCollegeId) !== String(req.user.collegeId)) {
        return res.status(403).json({ success: false, message: 'Access denied to another college schedules.' });
      }
      query.collegeId = req.user.collegeId;
    } else if (qCollegeId) {
      query.collegeId = qCollegeId;
    }

    if (routeId) query.route = routeId;
    if (busId) query.bus = busId;
    if (direction) query.direction = direction;
    if (tripPeriod) query.tripPeriod = tripPeriod;

    const schedules = await BusSchedule.find(query)
      .populate('collegeId', 'collegeName code location')
      .populate('route', 'name code busNumber startingLocation destination morningPickupTime eveningDepartureTime')
      .populate('bus', 'busNumber registrationNumber')
      .populate('stopTimings.stop', 'name area address')
      .sort({ tripPeriod: 1, departureMinutes: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: schedules.length,
      timezone: 'Asia/Kolkata',
      schedules,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create a new Bus Schedule (blocks duplicate unless explicitly updated)
 * POST /api/schedules
 */
exports.createSchedule = async (req, res) => {
  try {
    const {
      collegeId: bodyCollegeId,
      routeId,
      busId = null,
      tripPeriod,
      direction,
      departureMinutes,
      departureTimeFormatted,
      stopTimings = [],
      daysOfWeek,
      upsert = false,
    } = req.body;

    const targetCollegeId = resolveAdminCollegeScope(req, bodyCollegeId);
    if (!targetCollegeId) {
      return res.status(400).json({ success: false, message: 'College selection is required.' });
    }
    if (!routeId) {
      return res.status(400).json({ success: false, message: 'Route selection is required.' });
    }
    if (!['morning', 'evening'].includes(tripPeriod)) {
      return res.status(400).json({ success: false, message: 'Trip period must be morning or evening.' });
    }
    if (!['college_to_stops', 'stops_to_college'].includes(direction)) {
      return res.status(400).json({
        success: false,
        message: 'Direction must be college_to_stops or stops_to_college.',
      });
    }

    const depMins = resolveMinutes(departureMinutes, departureTimeFormatted);
    if (depMins === null) {
      return res.status(400).json({
        success: false,
        message: 'Valid departure time (0-1439 minutes in Asia/Kolkata) is required.',
      });
    }

    const [college, route] = await Promise.all([
      College.findById(targetCollegeId),
      Route.findById(routeId).populate('stops.stop'),
    ]);

    if (!college) {
      return res.status(400).json({ success: false, message: 'Invalid college selected.' });
    }
    if (!route || String(route.collegeId) !== String(college._id)) {
      return res.status(400).json({
        success: false,
        message: 'Selected route does not belong to the chosen college.',
      });
    }

    let normalizedBusId = busId || null;
    if (normalizedBusId) {
      const busDoc = await Bus.findById(normalizedBusId);
      if (!busDoc || String(busDoc.collegeId) !== String(college._id)) {
        return res.status(400).json({
          success: false,
          message: 'Selected bus does not belong to the chosen college.',
        });
      }
    }

    const duplicate = await BusSchedule.findOne({
      collegeId: college._id,
      route: route._id,
      bus: normalizedBusId,
      tripPeriod,
      direction,
    });

    if (duplicate && !upsert) {
      return res.status(409).json({
        success: false,
        message: 'A schedule already exists for this college, route, bus, period, and direction. Edit the existing schedule instead.',
        existingId: duplicate._id,
      });
    }

    const orderedSeq = getOrderedRouteSequence(route.toObject ? route.toObject() : route, direction, college);
    const stopOrderMap = new Map(
      orderedSeq.stops.map((s) => [String(s.stop?._id || s.stop), s])
    );

    const sanitizedStops = [];
    for (let i = 0; i < (stopTimings || []).length; i += 1) {
      const item = stopTimings[i];
      const stopIdStr = String(item.stop?._id || item.stop || '');
      const matched = stopOrderMap.get(stopIdStr);
      if (!stopIdStr || !matched) continue;

      const arrMins = resolveMinutes(item.arrivalMinutes, item.arrivalTimeFormatted);
      if (arrMins === null) {
        return res.status(400).json({
          success: false,
          message: `Invalid arrival time specified for stop ${matched.stop?.name || i + 1}.`,
        });
      }
      sanitizedStops.push({
        stop: matched.stop._id,
        stopName: matched.stop.name || item.stopName || '',
        order: Number(item.order) || matched.order || i + 1,
        arrivalMinutes: arrMins,
        arrivalTimeFormatted: formatMinutesTo12h(arrMins),
      });
    }

    const depFormatted = formatMinutesTo12h(depMins);

    let savedSchedule;
    if (duplicate && upsert) {
      duplicate.departureMinutes = depMins;
      duplicate.departureTimeFormatted = depFormatted;
      duplicate.timezone = 'Asia/Kolkata';
      if (Array.isArray(daysOfWeek) && daysOfWeek.length > 0) duplicate.daysOfWeek = daysOfWeek;
      if (sanitizedStops.length > 0) duplicate.stopTimings = sanitizedStops;
      duplicate.updatedBy = req.user._id;
      savedSchedule = await duplicate.save();
    } else {
      savedSchedule = await BusSchedule.create({
        collegeId: college._id,
        route: route._id,
        bus: normalizedBusId,
        tripPeriod,
        direction,
        departureMinutes: depMins,
        departureTimeFormatted: depFormatted,
        timezone: 'Asia/Kolkata',
        daysOfWeek: Array.isArray(daysOfWeek) && daysOfWeek.length > 0 ? daysOfWeek : [1, 2, 3, 4, 5, 6],
        stopTimings: sanitizedStops,
        updatedBy: req.user._id,
      });
    }

    // Sync Route default pickup/evening times when saving route-level default schedule
    if (!normalizedBusId) {
      if (tripPeriod === 'morning') {
        route.morningPickupTime = depFormatted;
      } else {
        route.eveningDepartureTime = depFormatted;
      }
      await route.save();
    }

    const populated = await BusSchedule.findById(savedSchedule._id)
      .populate('collegeId', 'collegeName code')
      .populate('route', 'name code busNumber startingLocation destination')
      .populate('bus', 'busNumber registrationNumber')
      .populate('stopTimings.stop', 'name area');

    return res.status(duplicate ? 200 : 201).json({
      success: true,
      message: duplicate ? 'Bus schedule updated successfully.' : 'Bus schedule created successfully.',
      schedule: populated,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate bus schedule prevented for the same route, bus, period, and direction.',
      });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update individual departure or stop timings while preserving other schedule fields
 * PUT /api/schedules/:id
 */
exports.updateSchedule = async (req, res) => {
  try {
    const schedule = await BusSchedule.findById(req.params.id);
    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found.' });
    }

    if (!assertCollegeAccess(req, schedule.collegeId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Schedule belongs to another college.',
      });
    }

    const { departureMinutes, departureTimeFormatted, stopTimings, daysOfWeek, active } = req.body;

    if (departureMinutes !== undefined || departureTimeFormatted !== undefined) {
      const depMins = resolveMinutes(departureMinutes, departureTimeFormatted);
      if (depMins === null) {
        return res.status(400).json({ success: false, message: 'Invalid departure time provided.' });
      }
      schedule.departureMinutes = depMins;
      schedule.departureTimeFormatted = formatMinutesTo12h(depMins);
    }

    if (Array.isArray(stopTimings)) {
      const existingMap = new Map(
        (schedule.stopTimings || []).map((st) => [String(st.stop), st.toObject ? st.toObject() : st])
      );

      for (let i = 0; i < stopTimings.length; i += 1) {
        const item = stopTimings[i];
        const sid = String(item.stop?._id || item.stop || '');
        if (!sid) continue;
        const arrMins = resolveMinutes(item.arrivalMinutes, item.arrivalTimeFormatted);
        if (arrMins === null) {
          return res.status(400).json({
            success: false,
            message: `Invalid stop arrival time at entry ${i + 1}.`,
          });
        }
        existingMap.set(sid, {
          stop: sid,
          stopName: item.stopName || existingMap.get(sid)?.stopName || '',
          order: Number(item.order) || existingMap.get(sid)?.order || i + 1,
          arrivalMinutes: arrMins,
          arrivalTimeFormatted: formatMinutesTo12h(arrMins),
        });
      }

      schedule.stopTimings = Array.from(existingMap.values()).sort((a, b) => a.order - b.order);
    }

    if (Array.isArray(daysOfWeek) && daysOfWeek.length > 0) {
      schedule.daysOfWeek = daysOfWeek;
    }
    if (active !== undefined) {
      schedule.active = Boolean(active);
    }
    schedule.updatedBy = req.user._id;

    await schedule.save();

    if (!schedule.bus) {
      const route = await Route.findById(schedule.route);
      if (route) {
        if (schedule.tripPeriod === 'morning') route.morningPickupTime = schedule.departureTimeFormatted;
        else route.eveningDepartureTime = schedule.departureTimeFormatted;
        await route.save();
      }
    }

    const populated = await BusSchedule.findById(schedule._id)
      .populate('collegeId', 'collegeName code')
      .populate('route', 'name code busNumber startingLocation destination')
      .populate('bus', 'busNumber registrationNumber')
      .populate('stopTimings.stop', 'name area');

    return res.status(200).json({
      success: true,
      message: 'Schedule timings updated successfully.',
      schedule: populated,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete a custom schedule entry
 * DELETE /api/schedules/:id
 */
exports.deleteSchedule = async (req, res) => {
  try {
    const schedule = await BusSchedule.findById(req.params.id);
    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found.' });
    }
    if (!assertCollegeAccess(req, schedule.collegeId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Schedule belongs to another college.',
      });
    }
    await BusSchedule.findByIdAndDelete(req.params.id);
    return res.status(200).json({ success: true, message: 'Schedule deleted.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Student / Driver Daily Schedule & Live Journey Endpoint (7-Day Calendar + Morning/Evening)
 * GET /api/schedules/daily?busId=...&routeId=...&date=YYYY-MM-DD&period=morning|evening&stopId=...
 */
exports.getDailyScheduleForView = async (req, res) => {
  try {
    const { busId, routeId, date, period, stopId } = req.query;
    const now = new Date();
    const days = getNextSevenDates(now);
    const todayKey = days[0].dateKey;
    const selectedDateKey = days.some((d) => d.dateKey === date) ? date : todayKey;
    const selectedDayMeta = days.find((d) => d.dateKey === selectedDateKey) || days[0];
    const isToday = selectedDateKey === todayKey;

    const localNow = getLocalDateParts(now);
    const selectedPeriod =
      period === 'morning' || period === 'evening'
        ? period
        : localNow.minutesSinceMidnight >= 12 * 60 + 30
        ? 'evening'
        : 'morning';

    let busDoc = null;
    let routeDoc = null;
    let collegeDoc = null;

    if (busId) {
      busDoc = await Bus.findById(busId)
        .populate('collegeId', 'collegeName code location latitude longitude')
        .populate({ path: 'assignedDriver', populate: { path: 'user', select: 'fullName' } })
        .populate({ path: 'assignedRoute', populate: { path: 'stops.stop' } })
        .lean();
      if (!busDoc) {
        return res.status(404).json({ success: false, message: 'Bus not found.' });
      }
      if (
        ['student', 'driver', 'admin'].includes(req.user?.role) &&
        req.user.collegeId &&
        busDoc.collegeId &&
        String(busDoc.collegeId._id || busDoc.collegeId) !== String(req.user.collegeId)
      ) {
        return res.status(403).json({ success: false, message: 'Forbidden: Bus belongs to another college.' });
      }
      routeDoc = busDoc.assignedRoute;
      collegeDoc = busDoc.collegeId;
    } else if (routeId) {
      routeDoc = await Route.findById(routeId)
        .populate('collegeId', 'collegeName code location latitude longitude')
        .populate('stops.stop')
        .lean();
      if (!routeDoc) {
        return res.status(404).json({ success: false, message: 'Route not found.' });
      }
      if (
        ['student', 'driver', 'admin'].includes(req.user?.role) &&
        req.user.collegeId &&
        routeDoc.collegeId &&
        String(routeDoc.collegeId._id || routeDoc.collegeId) !== String(req.user.collegeId)
      ) {
        return res.status(403).json({ success: false, message: 'Forbidden: Route belongs to another college.' });
      }
      collegeDoc = routeDoc.collegeId;
    } else {
      return res.status(400).json({ success: false, message: 'busId or routeId is required.' });
    }

    if (!routeDoc) {
      return res.status(200).json({
        success: true,
        days,
        selectedDate: selectedDateKey,
        selectedPeriod,
        isToday,
        scheduled: null,
        liveJourney: null,
        message: 'No route configured for this vehicle.',
      });
    }

    // Look up admin-configured BusSchedule: bus-specific first, fallback route default
    const scheduleQuery = {
      route: routeDoc._id,
      tripPeriod: selectedPeriod,
      active: { $ne: false },
    };
    const allMatchingSchedules = await BusSchedule.find(scheduleQuery)
      .populate('stopTimings.stop', 'name area address latitude longitude')
      .lean();

    const busSchedule =
      (busDoc && allMatchingSchedules.find((s) => s.bus && String(s.bus) === String(busDoc._id))) ||
      allMatchingSchedules.find((s) => !s.bus) ||
      null;

    // Check if scheduled for this weekday
    const isDayActive = busSchedule?.daysOfWeek?.length
      ? busSchedule.daysOfWeek.includes(selectedDayMeta.dayOfWeek)
      : selectedDayMeta.dayOfWeek !== 0; // default Mon-Sat

    const scheduledDirection =
      busSchedule?.direction ||
      (selectedPeriod === 'evening' ? 'college_to_stops' : 'stops_to_college');
    const orderedSeq = getOrderedRouteSequence(routeDoc, scheduledDirection, collegeDoc);

    const depMinutes = Number.isFinite(busSchedule?.departureMinutes)
      ? busSchedule.departureMinutes
      : parseClockTimeMinutes(
          selectedPeriod === 'evening'
            ? routeDoc.eveningDepartureTime || '4:35 PM'
            : routeDoc.morningPickupTime || '8:00 AM'
        ) ?? (selectedPeriod === 'evening' ? 16 * 60 + 35 : 8 * 60);

    const savedStopMap = new Map(
      (busSchedule?.stopTimings || []).map((st) => [String(st.stop?._id || st.stop), st])
    );

    let runningMins = depMinutes;
    const stopTimingsTable = orderedSeq.stops.map((entry, idx) => {
      const st = entry.stop;
      const stId = String(st?._id || '');
      const saved = savedStopMap.get(stId);
      let mins;
      if (saved && Number.isFinite(saved.arrivalMinutes)) {
        mins = saved.arrivalMinutes;
      } else {
        if (idx > 0) {
          const legDur = Number(orderedSeq.legDurations?.[idx - 1]);
          runningMins += Number.isFinite(legDur) && legDur > 0 ? legDur : 5;
        }
        mins = Math.min(1439, runningMins);
      }
      return {
        order: idx + 1,
        stopId: stId,
        stopName: st?.name || `Stop ${idx + 1}`,
        area: st?.area || '',
        latitude: st?.latitude ?? null,
        longitude: st?.longitude ?? null,
        scheduledMinutes: mins,
        scheduledTimeFormatted: saved?.arrivalTimeFormatted || formatMinutesTo12h(mins),
      };
    });

    // Fetch service-date trips ONLY for the selected date & bus (and legacy startTime match on today)
    let dateTrips = [];
    if (busDoc) {
      const dateMatchClauses = [{ serviceDate: selectedDateKey }];
      if (isToday) {
        dateMatchClauses.push({
          serviceDate: { $in: [null, ''] },
          startTime: { $gte: getLocalStartOfDay(now) },
        });
      }
      dateTrips = await Trip.find({
        bus: busDoc._id,
        $or: dateMatchClauses,
      })
        .sort({ startTime: -1, createdAt: -1 })
        .lean();
    }

    const expectedTripType = selectedPeriod === 'evening' ? 'evening_drop' : 'morning_pickup';
    const matchingPeriodTrips = dateTrips.filter((t) => t.tripType === expectedTripType);
    const activeTrip = isToday
      ? matchingPeriodTrips.find((t) => ['in_progress', 'delayed'].includes(t.status)) || null
      : null;
    const completedTrip = matchingPeriodTrips.find((t) => t.status === 'completed') || null;
    const cancelledTrip = matchingPeriodTrips.find((t) => t.status === 'cancelled') || null;

    // Determine exact departure/schedule status strictly for selectedDateKey
    let scheduleState = 'scheduled_future';
    let statusMessage = `Bus will leave at ${formatMinutesTo12h(depMinutes)}`;
    let busDeparted = false;

    if (!isDayActive && !activeTrip) {
      scheduleState = 'no_schedule';
      statusMessage = 'No trip scheduled for this day';
    } else if (isToday) {
      if (activeTrip) {
        scheduleState = activeTrip.status === 'delayed' ? 'delayed' : 'in_progress';
        const depFormatted = activeTrip.startTime
          ? formatMinutesTo12h(getLocalDateParts(new Date(activeTrip.startTime)).minutesSinceMidnight)
          : formatMinutesTo12h(depMinutes);
        statusMessage =
          activeTrip.status === 'delayed'
            ? `Trip Started (Departed ${depFormatted}) • Delayed +${activeTrip.delayMinutes || 0}m`
            : `Trip Started • Departed ${depFormatted}`;
      } else if (cancelledTrip) {
        scheduleState = 'cancelled';
        statusMessage = 'Trip Cancelled';
        busDeparted = true;
      } else if (completedTrip) {
        scheduleState = 'completed';
        statusMessage = 'Bus Left';
        busDeparted = true;
      } else {
        const targetEntry = stopId
          ? stopTimingsTable.find((s) => s.stopId === String(stopId))
          : stopTimingsTable[0];
        const refMinutes = targetEntry?.scheduledMinutes ?? depMinutes;
        if (localNow.minutesSinceMidnight > refMinutes + 2) {
          scheduleState = 'departed';
          statusMessage = 'Bus Left';
          busDeparted = true;
        } else {
          scheduleState = 'upcoming';
          statusMessage = `Bus will leave at ${formatMinutesTo12h(depMinutes)}`;
        }
      }
    }

    // Live Journey details strictly ONLY when activeTrip is actually running today
    let liveJourney = {
      isTripStarted: Boolean(activeTrip),
      status: scheduleState,
      statusMessage,
      busDeparted,
      actualDepartureIso: activeTrip?.startTime || null,
      actualDepartureFormatted: activeTrip?.startTime
        ? new Date(activeTrip.startTime).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: 'numeric',
            minute: '2-digit',
          })
        : null,
      direction: activeTrip?.direction || scheduledDirection,
      busLocation: null,
      etaAvailable: false,
      etaMessage: '',
      trafficAware: false,
      passedStopIds: [],
      nextStop: null,
      upcomingStops: [],
      routeStops: orderedSeq.stops,
      roadGeometry: orderedSeq.roadGeometry,
      routeSegments: activeTrip?.routeSegments || [],
      customStops: activeTrip?.customStops || [],
    };

    if (activeTrip && busDoc) {
      const driverSeq = getOrderedRouteSequence(
        routeDoc,
        activeTrip.direction || scheduledDirection,
        collegeDoc
      );
      const loc = busDoc.currentLocation;
      const progress = await computeLiveTripProgress({
        route: routeDoc,
        trip: activeTrip,
        latitude: loc?.latitude,
        longitude: loc?.longitude,
        heading: loc?.heading,
        updatedAt: loc?.updatedAt,
        college: collegeDoc,
        now,
      });

      const showGps = progress.gpsStatus !== 'offline' && typeof loc?.latitude === 'number';
      liveJourney = {
        ...liveJourney,
        tripId: activeTrip._id,
        direction: activeTrip.direction || driverSeq.travelDirection,
        busLocation: showGps ? loc : null,
        gpsStatus: progress.gpsStatus,
        gpsMessage: progress.gpsMessage,
        etaAvailable: Boolean(showGps && progress.etaAvailable),
        etaMessage: showGps ? progress.etaMessage : progress.gpsMessage,
        trafficAware: Boolean(progress.trafficAware),
        passedStopIds: progress.passedStopIds || [],
        nextStop: showGps ? progress.nextStopInfo || activeTrip.nextStop : activeTrip.nextStop,
        upcomingStops: showGps ? progress.upcomingStops || [] : [],
        routeStops:
          activeTrip.customStops?.length >= 2
            ? activeTrip.customStops
                .slice()
                .sort((a, b) => a.order - b.order)
                .map((cs, idx) => ({
                  order: idx + 1,
                  stop: {
                    _id: cs.stop || `custom_${idx}`,
                    name: cs.name,
                    area: cs.area || '',
                    latitude: cs.latitude,
                    longitude: cs.longitude,
                  },
                }))
            : driverSeq.stops,
        roadGeometry: driverSeq.roadGeometry,
      };
    }

    return res.status(200).json({
      success: true,
      timezone: 'Asia/Kolkata',
      days,
      selectedDate: selectedDateKey,
      selectedPeriod,
      isToday,
      isDayActive,
      scheduled: {
        scheduleId: busSchedule?._id || null,
        isDerivedDefault: !busSchedule,
        tripPeriod: selectedPeriod,
        direction: scheduledDirection,
        departureMinutes: depMinutes,
        departureTimeFormatted: formatMinutesTo12h(depMinutes),
        startingLocation: orderedSeq.startingLocation || routeDoc.startingLocation,
        destination: orderedSeq.destination || routeDoc.destination,
        stopTimings: stopTimingsTable,
      },
      liveJourney,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
