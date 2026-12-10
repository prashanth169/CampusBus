import React, { useState, useEffect, useMemo, useRef } from 'react';
import { studentAPI, notificationAPI, collegeAPI, busAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { Link } from 'react-router-dom';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  getOrderedRouteSequence,
  getDefaultTravelDirection,
  formatHhMmSs,
} from '../../utils/routeSequence';
import {
  Bus,
  MapPin,
  Clock,
  User,
  Navigation,
  ArrowRight,
  Bell,
  Building2,
  Compass,
  Footprints,
  Bike,
  Car,
  LocateFixed,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  ArrowLeftRight,
} from 'lucide-react';

const TRAVEL_MODES = [
  { id: 'walking', label: 'Walking', Icon: Footprints, gMode: 'walking' },
  { id: 'bike', label: 'Bike', Icon: Bike, gMode: 'bicycling' },
  { id: 'car', label: 'Car', Icon: Car, gMode: 'driving' },
];

function parseTimeStringToday(timeStr, offsetMinutes = 0) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;

  const d = new Date();
  d.setHours(hours, minutes + offsetMinutes, 0, 0);
  return d;
}

function formatClock(dateObj) {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return '—';
  return dateObj.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export default function StudentDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlightRef = useRef(false);
  const [error, setError] = useState('');
  const [liveData, setLiveData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);

  // College-scoped bus, route direction, & boarding stop selector
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [collegeBuses, setCollegeBuses] = useState([]);
  const [loadingBuses, setLoadingBuses] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState('');
  const [selectedStopId, setSelectedStopId] = useState('');
  const [viewDirection, setViewDirection] = useState(() => getDefaultTravelDirection(null));

  // Explicit opt-in Student Geolocation & Multi-Mode Travel Recommendation
  const [geoStatus, setGeoStatus] = useState('idle'); // 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported'
  const [geoError, setGeoError] = useState('');
  const [studentCoords, setStudentCoords] = useState(null);
  const [travelMode, setTravelMode] = useState('walking'); // 'walking' | 'bike' | 'car'
  const [modeRouteData, setModeRouteData] = useState(null);
  const [modeLoading, setModeLoading] = useState(false);
  const [modeError, setModeError] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const isStudentRole = user?.role === 'student';

  // 1-second tick for real-time HH:MM:SS countdown
  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    fetchDashboard();
    fetchAnnouncements();
    fetchColleges();

    const socket = getSocket();

    const handleLocationUpdate = (loc) => {
      setLiveData((prev) => {
        if (prev && String(prev.busId) !== String(loc.busId)) return prev;
        return {
          ...(prev || {}),
          busId: loc.busId,
          tripStarted: true,
          hasLiveGps: true,
          gpsStatus: loc.gpsStatus || 'live',
          etaReliable: loc.etaReliable !== false,
          deviceStatus: 'online',
          direction: loc.direction,
          location: {
            latitude: loc.latitude,
            longitude: loc.longitude,
            speed: loc.speed,
            heading: loc.heading,
            updatedAt: loc.timestamp || new Date(),
          },
          upcomingStops: loc.upcomingStops || prev?.upcomingStops || [],
          trip: {
            ...(prev?.trip || {}),
            status: loc.status || 'in_progress',
            nextStop: loc.nextStop || prev?.trip?.nextStop,
            currentStopIndex: loc.currentStopIndex || prev?.trip?.currentStopIndex,
            delayMinutes: loc.delayMinutes ?? prev?.trip?.delayMinutes,
          },
        };
      });
    };

    const handleTripStatus = () => {
      fetchDashboard();
      if (selectedBusId) {
        fetchBusLiveStatus(selectedBusId);
      }
    };

    socket.on('bus_location_update', handleLocationUpdate);
    socket.on('trip_started', handleTripStatus);
    socket.on('trip_delayed', handleTripStatus);
    socket.on('trip_completed', handleTripStatus);

    return () => {
      socket.off('bus_location_update', handleLocationUpdate);
      socket.off('trip_started', handleTripStatus);
      socket.off('trip_delayed', handleTripStatus);
      socket.off('trip_completed', handleTripStatus);
    };
  }, []);

  useEffect(() => {
    if (!selectedCollegeId) {
      setCollegeBuses([]);
      setSelectedBusId('');
      return;
    }
    loadBusesForCollege(selectedCollegeId);
  }, [selectedCollegeId]);

  useEffect(() => {
    if (!selectedBusId) {
      setLiveData(null);
      return;
    }
    fetchBusLiveStatus(selectedBusId);
    const socket = getSocket();
    socket.emit('join_bus', selectedBusId);

    const poll = setInterval(() => {
      fetchBusLiveStatus(selectedBusId);
    }, 6000);

    return () => {
      socket.emit('leave_bus', selectedBusId);
      clearInterval(poll);
    };
  }, [selectedBusId, viewDirection, selectedStopId]);

  const fetchColleges = async () => {
    try {
      const res = await collegeAPI.getAll();
      if (res.data.success) {
        setColleges(res.data.colleges || []);
      }
    } catch (e) {
      console.warn('Error fetching colleges:', e);
    }
  };

  const loadBusesForCollege = async (collegeId) => {
    setLoadingBuses(true);
    setError('');
    try {
      const res = await busAPI.getAll({ collegeId });
      if (res.data.success) {
        const list = res.data.buses || [];
        setCollegeBuses(list);
        if (list.length > 0) {
          setSelectedBusId((prev) =>
            list.some((b) => String(b._id) === String(prev)) ? prev : list[0]._id
          );
        } else {
          setSelectedBusId('');
        }
      }
    } catch (e) {
      setError(e.response?.data?.message || 'Unable to load buses for your college.');
    } finally {
      setLoadingBuses(false);
    }
  };

  const fetchBusLiveStatus = async (busId) => {
    try {
      const res = await busAPI.getLiveLocation(busId, {
        direction: viewDirection,
        stopId: selectedStopId || undefined,
      });
      if (res.data.success) {
        setLiveData(res.data);
        if (res.data.trip?.tripType === 'evening_drop') {
          setViewDirection('college_to_stops');
        } else if (res.data.trip?.tripType === 'morning_pickup') {
          setViewDirection('stops_to_college');
        }
      }
    } catch (e) {
      console.warn('Error loading live bus telemetry:', e);
    }
  };

  const fetchDashboard = async () => {
    try {
      const res = await studentAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        const defaultCollegeId =
          res.data.college?._id ||
          res.data.student?.collegeId?._id ||
          res.data.student?.collegeId ||
          user?.collegeId ||
          '';
        if (defaultCollegeId) {
          setSelectedCollegeId(String(defaultCollegeId));
        }
        if (res.data.bus?._id) {
          setSelectedBusId((prev) => prev || res.data.bus._id);
        }
        if (res.data.assignedStop?._id) {
          setSelectedStopId((prev) => prev || res.data.assignedStop._id);
        }
        if (res.data.activeTrip?.tripType) {
          setViewDirection(getDefaultTravelDirection(res.data.activeTrip));
        }
      }
    } catch (e) {
      setError('Failed to load your student dashboard. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualRefresh = async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);
    setError('');
    try {
      await Promise.all([
        fetchDashboard(),
        fetchAnnouncements(),
        selectedBusId ? fetchBusLiveStatus(selectedBusId) : Promise.resolve(),
      ]);
    } catch (e) {
      setError('Could not refresh live transit telemetry. Please try again.');
    } finally {
      setRefreshing(false);
      refreshInFlightRef.current = false;
    }
  };

  const fetchAnnouncements = async () => {
    try {
      const res = await notificationAPI.getNotifications();
      if (res.data.success) {
        setAnnouncements((res.data.notifications || []).slice(0, 3));
      }
    } catch (e) {
      console.warn(e);
    }
  };

  const requestStudentLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('unsupported');
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }
    setGeoStatus('requesting');
    setGeoError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStudentCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 20),
          capturedAt: new Date(),
        });
        setGeoStatus('granted');
      },
      (err) => {
        setGeoStatus('denied');
        setGeoError(
          err.code === 1
            ? 'Location permission was denied. You can still browse routes, bus timings, and live GPS normally.'
            : 'Unable to determine your current location. You can retry anytime.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const chosenBus = collegeBuses.find((b) => String(b._id) === String(selectedBusId)) || null;
  const bus = chosenBus || data?.bus;
  const route = liveData?.route || chosenBus?.assignedRoute || data?.route;
  const collegeObj =
    liveData?.college ||
    data?.college ||
    colleges.find((c) => String(c._id) === String(selectedCollegeId)) ||
    null;

  const activeTrip =
    liveData?.trip ||
    (data?.activeTrip && String(data?.bus?._id) === String(bus?._id) ? data.activeTrip : null);
  const isTripStarted = Boolean(
    liveData?.tripStarted ||
      (activeTrip && ['in_progress', 'delayed'].includes(activeTrip.status)) ||
      bus?.status === 'on_trip'
  );
  const effectiveDirection = activeTrip
    ? activeTrip.tripType === 'evening_drop'
      ? 'college_to_stops'
      : 'stops_to_college'
    : viewDirection;

  const orderedRoute = useMemo(
    () => getOrderedRouteSequence(route, effectiveDirection, collegeObj),
    [route, effectiveDirection, collegeObj]
  );

  const routeStops = orderedRoute.stops;
  const liveLoc = isTripStarted ? liveData?.location : null;
  const gpsStatus = liveData?.gpsStatus || (isTripStarted ? 'offline' : 'offline');
  const hasRealGps = Boolean(
    isTripStarted &&
      liveData?.etaReliable !== false &&
      gpsStatus !== 'offline' &&
      typeof liveLoc?.latitude === 'number' &&
      typeof liveLoc?.longitude === 'number'
  );

  const driver = liveData?.driver || bus?.assignedDriver;
  const upcomingStops = hasRealGps ? liveData?.upcomingStops || [] : [];

  const targetRouteStop = useMemo(() => {
    if (selectedStopId) {
      const found = routeStops.find((s) => String(s.stop?._id) === String(selectedStopId));
      if (found) return found;
    }
    if (data?.assignedStop?._id) {
      const foundAssigned = routeStops.find((s) => String(s.stop?._id) === String(data.assignedStop._id));
      if (foundAssigned) return foundAssigned;
    }
    return routeStops[0] || null;
  }, [routeStops, selectedStopId, data?.assignedStop?._id]);

  const targetStop = targetRouteStop?.stop || data?.assignedStop || null;

  const targetStopLiveEta = useMemo(() => {
    if (!targetStop || !hasRealGps) return null;
    return upcomingStops.find((u) => String(u.stopId) === String(targetStop._id)) || null;
  }, [targetStop, hasRealGps, upcomingStops]);

  // Fetch real mode-specific route geometry, distance & ETA whenever coords/stop/mode change
  useEffect(() => {
    let cancelled = false;
    async function loadTravelEta() {
      if (
        geoStatus !== 'granted' ||
        !studentCoords ||
        !targetStop ||
        typeof targetStop.latitude !== 'number' ||
        typeof targetStop.longitude !== 'number'
      ) {
        setModeRouteData(null);
        return;
      }

      setModeLoading(true);
      setModeError('');
      try {
        const res = await studentAPI.getTravelEta({
          originLat: studentCoords.latitude,
          originLng: studentCoords.longitude,
          destLat: targetStop.latitude,
          destLng: targetStop.longitude,
          mode: travelMode,
        });
        if (!cancelled && res.data?.success) {
          setModeRouteData(res.data);
        }
      } catch (err) {
        if (!cancelled) {
          setModeRouteData(null);
          setModeError(
            err.response?.data?.message ||
              'Unable to calculate route for the selected travel mode right now.'
          );
        }
      } finally {
        if (!cancelled) setModeLoading(false);
      }
    }

    loadTravelEta();
    return () => {
      cancelled = true;
    };
  }, [geoStatus, studentCoords?.latitude, studentCoords?.longitude, targetStop?._id, targetStop?.latitude, targetStop?.longitude, travelMode]);

  // Schedule & Departed Status (strictly today's local date, NEVER shifts to tomorrow!)
  const backendSchedule = liveData?.scheduleStatus || data?.scheduleStatus || null;
  const departureEvaluation = useMemo(() => {
    const baseTimeStr =
      effectiveDirection === 'college_to_stops'
        ? route?.eveningDepartureTime || '4:35 PM'
        : route?.morningPickupTime || '8:00 AM';

    const targetIndex = routeStops.findIndex((s) => String(s.stop?._id) === String(targetStop?._id));
    let stopOffset = 0;
    if (targetIndex > 0) {
      if (Array.isArray(orderedRoute.legDurations) && orderedRoute.legDurations.length >= targetIndex) {
        stopOffset = orderedRoute.legDurations
          .slice(0, targetIndex)
          .reduce((a, b) => a + (Number(b) || 0), 0);
      } else {
        stopOffset = targetIndex * 4;
      }
    }

    // Never call setDate(+1); keep strictly anchored to TODAY
    const todayScheduledStopDate = parseTimeStringToday(baseTimeStr, stopOffset);

    let busDeparted = false;
    if (backendSchedule && backendSchedule.travelDirection === effectiveDirection) {
      busDeparted = Boolean(backendSchedule.busDeparted);
    } else if (isTripStarted) {
      // Check if active bus has already moved past student's stop
      const stopOrd = targetRouteStop?.order || targetIndex + 1;
      if (stopOrd > 0 && Number.isFinite(activeTrip?.currentStopIndex) && activeTrip.currentStopIndex > stopOrd) {
        busDeparted = true;
      }
    } else if (todayScheduledStopDate && nowMs > todayScheduledStopDate.getTime() + 2 * 60000) {
      busDeparted = true;
    }

    let busArrivalDate = null;
    let arrivalSource = 'scheduled';

    if (hasRealGps && targetStopLiveEta) {
      busArrivalDate = targetStopLiveEta.estimatedArrivalIso
        ? new Date(targetStopLiveEta.estimatedArrivalIso)
        : new Date(nowMs + targetStopLiveEta.etaMinutes * 60000);
      arrivalSource = 'live';
    } else if (!isTripStarted && !busDeparted && todayScheduledStopDate) {
      busArrivalDate = todayScheduledStopDate;
      arrivalSource = 'scheduled';
    }

    return {
      busDeparted,
      busArrivalDate,
      arrivalSource,
      todayScheduledStopDate,
    };
  }, [
    effectiveDirection,
    route?.morningPickupTime,
    route?.eveningDepartureTime,
    routeStops,
    orderedRoute.legDurations,
    targetStop?._id,
    targetRouteStop?.order,
    backendSchedule,
    isTripStarted,
    activeTrip?.currentStopIndex,
    hasRealGps,
    targetStopLiveEta,
    nowMs,
  ]);

  const departureRecommendation = useMemo(() => {
    if (geoStatus !== 'granted' || !studentCoords || !targetStop) return null;

    const busDeparted = departureEvaluation.busDeparted;
    const busArrivalDate = departureEvaluation.busArrivalDate;

    const travelMeters = modeRouteData?.distanceMeters ?? null;
    const travelMinutes = modeRouteData?.durationMinutes ?? null;
    const travelSeconds = modeRouteData?.durationSeconds ?? null;

    if (busDeparted) {
      return {
        busDeparted: true,
        travelMeters,
        travelMinutes,
        busArrivalDate: departureEvaluation.todayScheduledStopDate,
        arrivalSource: departureEvaluation.arrivalSource,
      };
    }

    if (!busArrivalDate || !Number.isFinite(travelMinutes)) {
      return {
        busDeparted: false,
        travelMeters,
        travelMinutes,
        busArrivalDate,
        arrivalSource: departureEvaluation.arrivalSource,
      };
    }

    const recommendedStopArrival = new Date(busArrivalDate.getTime() - 2 * 60000);
    const recommendedDeparture = new Date(
      recommendedStopArrival.getTime() - (Number.isFinite(travelSeconds) ? travelSeconds * 1000 : travelMinutes * 60000)
    );
    const secondsUntilLeave = Math.max(0, Math.floor((recommendedDeparture.getTime() - nowMs) / 1000));
    const secondsUntilBus = Math.max(0, Math.floor((busArrivalDate.getTime() - nowMs) / 1000));
    const shouldLeaveNow = secondsUntilLeave <= 120 && secondsUntilBus > 0;

    return {
      busDeparted: false,
      travelMeters,
      travelMinutes,
      busArrivalDate,
      arrivalSource: departureEvaluation.arrivalSource,
      recommendedStopArrival,
      recommendedDeparture,
      secondsUntilLeave,
      secondsUntilBus,
      countdownText: formatHhMmSs(secondsUntilLeave),
      busCountdownText: formatHhMmSs(secondsUntilBus),
      shouldLeaveNow,
    };
  }, [geoStatus, studentCoords, targetStop, modeRouteData, departureEvaluation, nowMs]);

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading your transit dashboard..." />;
  }

  const displayName = user?.fullName || data?.student?.user?.fullName || 'Student';
  const studentCollegeName =
    data?.college?.collegeName ||
    user?.collegeName ||
    colleges.find((c) => String(c._id) === String(selectedCollegeId))?.collegeName ||
    'Campus Bus Mate';

  const activeTravelModeObj = TRAVEL_MODES.find((m) => m.id === travelMode) || TRAVEL_MODES[0];

  const getStatusBadge = () => {
    if (!bus) return <span className="text-slate-400 text-xs">Select a Bus</span>;
    if (departureEvaluation.busDeparted) {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-rose-50 text-rose-700 border border-rose-200">
          Bus Already Departed
        </span>
      );
    }
    if (activeTrip?.status === 'delayed') {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
          Delayed (+{activeTrip.delayMinutes}m)
        </span>
      );
    }
    if (isTripStarted) {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          {hasRealGps ? 'Live GPS Active' : 'Trip Active (GPS Pending)'}
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        Scheduled Today
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white rounded-2xl p-6 border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-campus-navy">
            Welcome, {displayName}!
          </h1>
          <p className="text-xs text-campus-muted mt-1">
            {studentCollegeName}
            {data?.student?.rollNumber ? (
              <>
                {' '}• Roll No: <span className="font-semibold text-campus-dark">{data.student.rollNumber}</span>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {getStatusBadge()}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl border border-campus-border bg-white hover:bg-slate-50 text-campus-navy transition disabled:opacity-60"
            title="Refresh Dashboard Telemetry"
            aria-label="Refresh Dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-campus-royal' : ''}`} />
          </button>
          <Link
            to={`/student/tracking${selectedBusId ? `?busId=${selectedBusId}` : ''}`}
            className="flex items-center gap-1.5 px-4 py-2 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-semibold rounded-xl transition shadow-sm"
          >
            <Navigation className="w-4 h-4" />
            Live Map Track
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* College-Isolated Bus, Travel Direction & Boarding Stop Selector */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-campus-border shadow-soft space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-campus-navy flex items-center gap-2">
              <Building2 className="w-4 h-4 text-campus-royal" />
              Your College Fleet & Boarding Stop
            </h2>
            <p className="text-xs text-campus-muted mt-0.5">
              Showing authorized buses and routes for <strong>{studentCollegeName}</strong>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!activeTrip && (
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setViewDirection('stops_to_college')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    effectiveDirection === 'stops_to_college'
                      ? 'bg-white text-campus-navy shadow-xs font-bold'
                      : 'text-campus-muted'
                  }`}
                >
                  Stops → College
                </button>
                <button
                  type="button"
                  onClick={() => setViewDirection('college_to_stops')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    effectiveDirection === 'college_to_stops'
                      ? 'bg-white text-campus-navy shadow-xs font-bold'
                      : 'text-campus-muted'
                  }`}
                >
                  College → Stops
                </button>
              </div>
            )}
            <Link
              to="/student/tracking"
              className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1 shrink-0"
            >
              Full Bus Search <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {isStudentRole ? (
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-campus-dark mb-1">Assigned College</label>
              <div className="px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 font-semibold text-campus-navy flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-campus-royal shrink-0" />
                <span className="truncate">{studentCollegeName}</span>
              </div>
            </div>
          ) : (
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-campus-dark mb-1">Select College</label>
              <SearchableSelect
                options={colleges}
                value={selectedCollegeId}
                onChange={(val) => setSelectedCollegeId(val)}
                placeholder="Search and select college..."
              />
            </div>
          )}

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-campus-dark mb-1">
              Select Bus ({loadingBuses ? 'Loading...' : `${collegeBuses.length} available`})
            </label>
            {loadingBuses ? (
              <div className="h-[38px] px-3 rounded-xl border border-campus-border bg-slate-50 flex items-center">
                <LoadingSpinner size="xs" inline label="Loading college buses..." />
              </div>
            ) : (
              <SearchableSelect
                options={collegeBuses}
                value={selectedBusId}
                onChange={(val) => setSelectedBusId(val)}
                disabled={!selectedCollegeId}
                placeholder={collegeBuses.length === 0 ? 'No buses available' : 'Search bus number or route...'}
                searchPlaceholder="Search bus number, route, or stop (typos supported)..."
                getOptionValue={(b) => b._id}
                getOptionLabel={(b) => `${b.busNumber}${b.assignedRoute?.name ? ` – ${b.assignedRoute.name}` : ''}`}
                getOptionSubLabel={(b) =>
                  b.assignedRoute?.startingLocation
                    ? `${b.assignedRoute.startingLocation} (${b.assignedRoute.stops?.length || 0} stops)`
                    : b.registrationNumber || b.status
                }
              />
            )}
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-campus-dark mb-1">Your Boarding Stop</label>
            <select
              value={targetStop?._id || ''}
              onChange={(e) => setSelectedStopId(e.target.value)}
              className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:border-campus-royal"
            >
              {routeStops.length === 0 ? (
                <option value="">No route stops loaded</option>
              ) : (
                routeStops.map((s) => (
                  <option key={`${s.stop?._id}_${s.order}`} value={s.stop?._id}>
                    {s.order}. {s.stop?.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Smart Departure Recommendations & Travel Mode Card */}
      <div className="bg-gradient-to-br from-white to-blue-50/40 rounded-2xl p-5 sm:p-6 border border-campus-border shadow-soft space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-campus-navy flex items-center gap-2">
              <activeTravelModeObj.Icon className="w-4 h-4 text-campus-royal" />
              Smart Departure Recommendation
            </h2>
            <p className="text-xs text-campus-muted mt-0.5">
              Choose how you travel to your stop and get a live <strong>HH:MM:SS</strong> leave-home countdown (with a 2-minute stop safety buffer).
            </p>
          </div>

          {geoStatus !== 'granted' ? (
            <button
              type="button"
              onClick={requestStudentLocation}
              disabled={geoStatus === 'requesting'}
              className="px-4 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm transition flex items-center gap-2 self-start sm:self-center disabled:opacity-70"
            >
              {geoStatus === 'requesting' ? (
                <LoadingSpinner size="xs" color="white" inline label="Checking Location..." />
              ) : (
                <>
                  <LocateFixed className="w-4 h-4" />
                  Allow Current Location
                </>
              )}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
              {/* Travel Mode Pills */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-campus-border">
                {TRAVEL_MODES.map(({ id, label, Icon }) => {
                  const active = travelMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTravelMode(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                        active
                          ? 'bg-campus-navy text-white shadow-xs'
                          : 'text-campus-muted hover:text-campus-navy'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={requestStudentLocation}
                className="px-3 py-1.5 rounded-xl border border-campus-border bg-white hover:bg-slate-50 text-xs font-semibold text-campus-navy flex items-center gap-1.5"
              >
                <LocateFixed className="w-3.5 h-3.5 text-campus-teal" />
                Refresh Location
              </button>
            </div>
          )}
        </div>

        {geoError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{geoError}</span>
          </div>
        )}

        {geoStatus === 'idle' && !geoError && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-campus-border text-xs text-campus-muted">
            Click <strong>Allow Current Location</strong> to choose Walking, Bike, or Car and compute real route distance & countdown to{' '}
            <strong>{targetStop?.name || 'your bus stop'}</strong>. Your GPS is read only when requested.
          </div>
        )}

        {modeError && geoStatus === 'granted' && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between gap-2">
            <span>{modeError}</span>
            {targetStop?.latitude && studentCoords && (
              <a
                href={`https://www.google.com/maps/dir/?api=1&origin=${studentCoords.latitude},${studentCoords.longitude}&destination=${targetStop.latitude},${targetStop.longitude}&travelmode=${activeTravelModeObj.gMode}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-campus-royal hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Open Google Maps <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}

        {geoStatus === 'granted' && modeLoading && (
          <div className="p-4 rounded-xl bg-white border border-campus-border flex items-center justify-center">
            <LoadingSpinner size="sm" inline label={`Calculating real ${activeTravelModeObj.label.toLowerCase()} route & ETA...`} />
          </div>
        )}

        {geoStatus === 'granted' && !modeLoading && departureRecommendation && (
          <div className="space-y-3">
            {departureRecommendation.busDeparted ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>
                    Bus Already Departed — Today&apos;s{' '}
                    {effectiveDirection === 'college_to_stops' ? 'evening' : 'morning'} scheduled trip at{' '}
                    {formatClock(departureRecommendation.busArrivalDate)} has already left.
                    {effectiveDirection === 'stops_to_college'
                      ? ' Switch to College → Stops if checking the evening return schedule.'
                      : ' Schedule resets automatically tomorrow.'}
                  </span>
                </div>
              </div>
            ) : (
              <>
                {departureRecommendation.shouldLeaveNow && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Time to leave now ({activeTravelModeObj.label})! Travel{' '}
                      {formatDistance(departureRecommendation.travelMeters)} ({departureRecommendation.travelMinutes} min) to reach{' '}
                      {targetStop?.name} by {formatClock(departureRecommendation.recommendedStopArrival)}.
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white border border-campus-border">
                    <span className="text-[11px] text-campus-muted block">
                      {activeTravelModeObj.label} Distance
                    </span>
                    <span className="font-bold text-sm text-campus-navy block mt-0.5">
                      {formatDistance(departureRecommendation.travelMeters)}
                    </span>
                    <span className="text-[10px] text-campus-muted truncate block">{targetStop?.name}</span>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-campus-border">
                    <span className="text-[11px] text-campus-muted block">
                      {activeTravelModeObj.label} Time
                    </span>
                    <span className="font-bold text-sm text-campus-navy block mt-0.5">
                      {departureRecommendation.travelMinutes ? `${departureRecommendation.travelMinutes} mins` : '—'}
                    </span>
                    <span className="text-[10px] text-campus-teal font-semibold block truncate">
                      {modeRouteData?.trafficAware
                        ? 'Google Traffic ETA'
                        : modeRouteData?.provider?.includes('osrm')
                        ? 'Street Network Route'
                        : 'Mode ETA'}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-campus-border">
                    <span className="text-[11px] text-campus-muted block">
                      Bus Arrival ({departureRecommendation.arrivalSource === 'live' ? 'Live GPS' : 'Sched'})
                    </span>
                    <span className="font-bold text-sm text-campus-navy block mt-0.5">
                      {formatClock(departureRecommendation.busArrivalDate)}
                    </span>
                    <span className="text-[10px] text-campus-teal font-mono font-bold block">
                      Arrives in {departureRecommendation.busCountdownText || '—'}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-campus-border">
                    <span className="text-[11px] text-campus-muted block">Arrive at Stop By</span>
                    <span className="font-bold text-sm text-campus-navy block mt-0.5">
                      {formatClock(departureRecommendation.recommendedStopArrival)}
                    </span>
                    <span className="text-[10px] text-campus-muted block">2 min waiting buffer</span>
                  </div>

                  <div className="p-3 rounded-xl bg-campus-navy text-white border border-campus-navy">
                    <span className="text-[11px] text-slate-300 block">
                      Leave Home ({formatClock(departureRecommendation.recommendedDeparture)})
                    </span>
                    <span className="font-mono font-bold text-sm text-teal-300 block mt-0.5">
                      {departureRecommendation.secondsUntilLeave > 0
                        ? `Leave home in ${departureRecommendation.countdownText}`
                        : 'Leave home now!'}
                    </span>
                    {modeRouteData?.googleMapsUrl && (
                      <a
                        href={modeRouteData.googleMapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-blue-200 hover:underline inline-flex items-center gap-1 mt-0.5"
                      >
                        Check in Google Maps <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Selected Bus</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-campus-royal flex items-center justify-center">
              <Bus className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">{bus?.busNumber || 'Not Selected'}</div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            Reg: {bus?.registrationNumber || 'Pending'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Driver & Direction</span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-campus-teal flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-lg font-bold text-campus-navy truncate">
            {driver?.user?.fullName || 'Assigned Soon'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 flex items-center gap-1">
            <Compass className="w-3 h-3" />
            {hasRealGps
              ? `${liveData?.direction || 'Moving'} • ${Math.round(liveLoc.speed || 0)} km/h`
              : effectiveDirection === 'college_to_stops'
              ? 'College → Stops'
              : 'Stops → College'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Today&apos;s Schedule</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <ArrowLeftRight className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-base font-bold text-campus-navy truncate">
            {effectiveDirection === 'college_to_stops'
              ? `Evening: ${route?.eveningDepartureTime || '4:35 PM'}`
              : `Morning: ${route?.morningPickupTime || '8:00 AM'}`}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {orderedRoute.startingLocation || route?.startingLocation} →{' '}
            {orderedRoute.destination || route?.destination}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">
              {targetStop ? `ETA @ ${targetStop.name}` : 'Next Stop ETA'}
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">
            {departureEvaluation.busDeparted
              ? 'Bus Left'
              : hasRealGps
              ? targetStopLiveEta
                ? `${targetStopLiveEta.etaMinutes} Mins`
                : activeTrip?.nextStop?.etaMinutes !== undefined
                ? `${activeTrip.nextStop.etaMinutes} Mins`
                : 'Live'
              : isTripStarted
              ? 'GPS Outdated'
              : 'Not Started'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {departureEvaluation.busDeparted
              ? 'Today’s bus has already departed'
              : hasRealGps && targetStopLiveEta
              ? `Remaining: ${formatDistance(targetStopLiveEta.distanceMeters)}${gpsStatus === 'stale' ? ' (GPS lagged)' : ''}`
              : isTripStarted
              ? liveData?.gpsMessage || 'Awaiting fresh driver GPS'
              : 'Driver has not started the trip yet'}
          </p>
        </div>
      </div>

      {/* Main Map Preview & Route Timeline Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-campus-border shadow-soft space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Navigation className="w-4 h-4 text-campus-royal" />
              <h2 className="font-bold text-sm text-campus-navy">
                {bus ? `${bus.busNumber} Route & ${hasRealGps ? 'Live Bus GPS' : 'Route Map'}` : 'Route Preview'}
              </h2>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-campus-muted">
              {hasRealGps && liveLoc?.updatedAt && (
                <span>Updated {new Date(liveLoc.updatedAt).toLocaleTimeString()}</span>
              )}
              <Link
                to={`/student/tracking${selectedBusId ? `?busId=${selectedBusId}` : ''}`}
                className="font-semibold text-campus-royal hover:underline flex items-center gap-1"
              >
                Full Map View <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <UniversalMap
            busLocation={hasRealGps ? liveLoc : null}
            busMeta={
              bus
                ? {
                    registrationNumber: bus.registrationNumber,
                    routeName: route?.name,
                    driverName: driver?.user?.fullName,
                    direction: liveData?.direction,
                  }
                : null
            }
            studentLocation={studentCoords}
            studentToStopGeometry={modeRouteData?.geometry || []}
            studentTravelMode={travelMode}
            stops={routeStops}
            roadGeometry={orderedRoute.roadGeometry || []}
            routeColor={route?.color || '#2563EB'}
            routingStatus={route?.routingStatus || 'ok'}
            routingError={route?.routingError || ''}
            busNumber={bus?.busNumber || 'BUS'}
            nextStopName={hasRealGps ? activeTrip?.nextStop?.name : ''}
            highlightStopName={targetStop?.name}
            currentStopOrder={hasRealGps ? activeTrip?.currentStopIndex || 0 : 0}
            contextKey={`${selectedBusId}:${effectiveDirection}`}
            height="350px"
          />
        </div>

        {/* Route Stops Card */}
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-sm text-campus-navy">
              Route Sequence ({routeStops.length})
            </h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-campus-dark">
              {effectiveDirection === 'college_to_stops' ? 'College → Stops' : 'Stops → College'}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[350px] pr-1">
            {routeStops.length > 0 ? (
              routeStops.map((s, idx) => {
                const stopObj = s.stop || s;
                const isMyStop = targetStop && String(stopObj._id) === String(targetStop._id);
                const isCurrentNext = hasRealGps && stopObj.name === activeTrip?.nextStop?.name;
                const liveStopEta = upcomingStops.find((u) => String(u.stopId) === String(stopObj._id));

                return (
                  <div
                    key={`${stopObj._id || idx}_${s.order}`}
                    onClick={() => stopObj._id && setSelectedStopId(stopObj._id)}
                    className={`p-3 rounded-xl border text-xs cursor-pointer transition ${
                      isMyStop
                        ? 'border-campus-royal bg-blue-50/50'
                        : isCurrentNext
                        ? 'border-campus-teal bg-teal-50/40'
                        : 'border-campus-border bg-slate-50/50 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-campus-navy">
                        {s.order}. {stopObj.name}
                      </span>
                      {isMyStop && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-campus-royal text-white shrink-0">
                          Your Stop
                        </span>
                      )}
                      {isCurrentNext && !isMyStop && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-campus-teal text-white shrink-0">
                          Next Stop
                        </span>
                      )}
                    </div>
                    {hasRealGps && liveStopEta ? (
                      <p className="text-[11px] text-campus-royal font-semibold mt-1">
                        ETA ~{liveStopEta.etaMinutes} min ({formatClock(new Date(liveStopEta.estimatedArrivalIso))}) •{' '}
                        {formatDistance(liveStopEta.distanceMeters)}
                      </p>
                    ) : (
                      stopObj.address && (
                        <p className="text-[11px] text-campus-muted mt-1 truncate">{stopObj.address}</p>
                      )
                    )}
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-campus-muted py-8 text-center">
                Select a bus above to inspect its route stops.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Announcements */}
      <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-campus-royal" />
            <h2 className="font-bold text-sm text-campus-navy">Latest Transit Announcements</h2>
          </div>
          <Link to="/student/notifications" className="text-xs font-semibold text-campus-royal hover:underline">
            View All
          </Link>
        </div>
        <div className="divide-y divide-campus-border">
          {announcements.length === 0 ? (
            <p className="text-xs text-campus-muted py-4">No recent announcements.</p>
          ) : (
            announcements.map((a) => (
              <div key={a._id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-xs text-campus-dark">{a.title}</span>
                  <span className="text-[10px] text-campus-muted">
                    {new Date(a.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-xs text-campus-muted mt-0.5">{a.message}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
