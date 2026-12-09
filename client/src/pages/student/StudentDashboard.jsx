import React, { useState, useEffect, useMemo } from 'react';
import { studentAPI, notificationAPI, collegeAPI, busAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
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
  LocateFixed,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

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

function formatCountdown(targetDate, nowMs) {
  if (!targetDate) return '—';
  const diffMin = Math.round((targetDate.getTime() - nowMs) / 60000);
  if (diffMin <= 0) return 'Now';
  if (diffMin < 60) return `${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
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
  const [error, setError] = useState('');
  const [liveData, setLiveData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);

  // College-scoped bus & boarding stop selector
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [collegeBuses, setCollegeBuses] = useState([]);
  const [loadingBuses, setLoadingBuses] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState('');
  const [selectedStopId, setSelectedStopId] = useState('');

  // Explicit opt-in Student Geolocation for Smart Departure Recommendation
  const [geoStatus, setGeoStatus] = useState('idle'); // 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported'
  const [geoError, setGeoError] = useState('');
  const [studentCoords, setStudentCoords] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const navigate = useNavigate();
  const isStudentRole = user?.role === 'student';

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 15000);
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
  }, [selectedBusId]);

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
      const res = await busAPI.getLiveLocation(busId);
      if (res.data.success) {
        setLiveData(res.data);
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
      }
    } catch (e) {
      setError('Failed to load your student dashboard. Please try refreshing.');
    } finally {
      setLoading(false);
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
  const activeTrip =
    liveData?.trip ||
    (data?.activeTrip && String(data?.bus?._id) === String(bus?._id) ? data.activeTrip : null);
  const isTripStarted = Boolean(
    liveData?.tripStarted ||
      (activeTrip && ['in_progress', 'delayed'].includes(activeTrip.status)) ||
      bus?.status === 'on_trip'
  );
  const liveLoc = isTripStarted ? liveData?.location : null;
  const hasRealGps =
    isTripStarted &&
    typeof liveLoc?.latitude === 'number' &&
    typeof liveLoc?.longitude === 'number';

  const driver = liveData?.driver || bus?.assignedDriver;
  const routeStops = useMemo(() => (route?.stops || []).slice().sort((a, b) => a.order - b.order), [route]);
  const upcomingStops = isTripStarted ? liveData?.upcomingStops || [] : [];

  // Target boarding stop (defaults to assignedStop or selectedStopId or first stop on route)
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
    if (!targetStop || !isTripStarted) return null;
    return upcomingStops.find((u) => String(u.stopId) === String(targetStop._id)) || null;
  }, [targetStop, isTripStarted, upcomingStops]);

  const departureRecommendation = useMemo(() => {
    if (!studentCoords || !targetStop || typeof targetStop.latitude !== 'number') return null;
    const straightMeters = haversineMeters(
      studentCoords.latitude,
      studentCoords.longitude,
      targetStop.latitude,
      targetStop.longitude
    );
    // Account for pedestrian street routing factor (1.2x) at avg walking pace 4.8 km/h (80 m/min)
    const walkMeters = Math.round(straightMeters * 1.2);
    const walkingMinutes = Math.max(1, Math.round(walkMeters / 80));

    let busArrivalDate = null;
    let arrivalSource = 'scheduled';

    if (isTripStarted && targetStopLiveEta && Number.isFinite(targetStopLiveEta.etaMinutes)) {
      busArrivalDate = new Date(nowMs + targetStopLiveEta.etaMinutes * 60000);
      arrivalSource = 'live';
    } else if (route?.morningPickupTime) {
      const offset = Number(targetRouteStop?.scheduledTimeOffsetMinutes ?? ((targetRouteStop?.order || 1) - 1) * 4);
      const parsed = parseTimeStringToday(route.morningPickupTime, offset);
      if (parsed) {
        if (parsed.getTime() < nowMs - 30 * 60000) {
          parsed.setDate(parsed.getDate() + 1);
        }
        busArrivalDate = parsed;
      }
    }

    if (!busArrivalDate) return { straightMeters, walkMeters, walkingMinutes, busArrivalDate: null };

    const recommendedStopArrival = new Date(busArrivalDate.getTime() - 2 * 60000);
    const recommendedDeparture = new Date(recommendedStopArrival.getTime() - walkingMinutes * 60000);
    const minsUntilLeave = Math.round((recommendedDeparture.getTime() - nowMs) / 60000);
    const shouldLeaveNow = minsUntilLeave <= 2 && busArrivalDate.getTime() > nowMs;

    return {
      straightMeters,
      walkMeters,
      walkingMinutes,
      busArrivalDate,
      arrivalSource,
      recommendedStopArrival,
      recommendedDeparture,
      minsUntilLeave,
      shouldLeaveNow,
    };
  }, [studentCoords, targetStop, targetRouteStop, isTripStarted, targetStopLiveEta, route?.morningPickupTime, nowMs]);

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading your transit dashboard..." />;
  }

  const displayName = user?.fullName || data?.student?.user?.fullName || 'Student';
  const studentCollegeName =
    data?.college?.collegeName ||
    user?.collegeName ||
    colleges.find((c) => String(c._id) === String(selectedCollegeId))?.collegeName ||
    'Campus Bus Mate';

  const getStatusBadge = () => {
    if (!bus) return <span className="text-slate-400 text-xs">Select a Bus</span>;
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
          Trip In Progress
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        Trip Not Started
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
        <div className="flex items-center gap-2">
          {getStatusBadge()}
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

      {/* College-Isolated Bus & Boarding Stop Selector */}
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
          <Link
            to="/student/tracking"
            className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1 shrink-0"
          >
            Full Bus Search & Live Map <ArrowRight className="w-3.5 h-3.5" />
          </Link>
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
                searchPlaceholder="Search bus number, route, or stop..."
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
                  <option key={s.stop?._id} value={s.stop?._id}>
                    {s.order}. {s.stop?.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {/* Smart Departure Recommendations Card (Opt-in Location Access) */}
      <div className="bg-gradient-to-br from-white to-blue-50/40 rounded-2xl p-5 sm:p-6 border border-campus-border shadow-soft">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-campus-navy flex items-center gap-2">
              <Footprints className="w-4 h-4 text-campus-royal" />
              Smart Departure Recommendation
            </h2>
            <p className="text-xs text-campus-muted mt-0.5">
              Leave home at the ideal time to arrive at your stop at least <strong>2 minutes</strong> before the bus arrives.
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
            <button
              type="button"
              onClick={requestStudentLocation}
              className="px-3 py-1.5 rounded-xl border border-campus-border bg-white hover:bg-slate-50 text-xs font-semibold text-campus-navy flex items-center gap-1.5 self-start sm:self-center"
            >
              <LocateFixed className="w-3.5 h-3.5 text-campus-teal" />
              Refresh My Location
            </button>
          )}
        </div>

        {geoError && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{geoError}</span>
          </div>
        )}

        {geoStatus === 'idle' && !geoError && (
          <div className="mt-3 p-3.5 rounded-xl bg-slate-50 border border-campus-border text-xs text-campus-muted">
            Click <strong>Allow Current Location</strong> to calculate walking distance & recommended departure time to{' '}
            <strong>{targetStop?.name || 'your bus stop'}</strong>. Your location is read once on request and never tracked continuously.
          </div>
        )}

        {departureRecommendation && (
          <div className="mt-4 space-y-3">
            {departureRecommendation.shouldLeaveNow && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Time to leave now! Walk {formatDistance(departureRecommendation.walkMeters)} ({departureRecommendation.walkingMinutes} min) to reach{' '}
                  {targetStop?.name} by {formatClock(departureRecommendation.recommendedStopArrival)}.
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Distance to Stop</span>
                <span className="font-bold text-sm text-campus-navy block mt-0.5">
                  {formatDistance(departureRecommendation.walkMeters)}
                </span>
                <span className="text-[10px] text-campus-muted truncate block">{targetStop?.name}</span>
              </div>

              <div className="p-3 rounded-xl bg-white border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Walking Time</span>
                <span className="font-bold text-sm text-campus-navy block mt-0.5">
                  {departureRecommendation.walkingMinutes} mins
                </span>
                <span className="text-[10px] text-campus-muted block">~4.8 km/h pace</span>
              </div>

              <div className="p-3 rounded-xl bg-white border border-campus-border">
                <span className="text-[11px] text-campus-muted block">
                  Bus Arrival ({departureRecommendation.arrivalSource === 'live' ? 'Live' : 'Sched'})
                </span>
                <span className="font-bold text-sm text-campus-navy block mt-0.5">
                  {formatClock(departureRecommendation.busArrivalDate)}
                </span>
                <span className="text-[10px] text-campus-teal font-semibold block">
                  Countdown: {formatCountdown(departureRecommendation.busArrivalDate, nowMs)}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-white border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Arrive at Stop By</span>
                <span className="font-bold text-sm text-campus-navy block mt-0.5">
                  {formatClock(departureRecommendation.recommendedStopArrival)}
                </span>
                <span className="text-[10px] text-campus-muted block">Includes 2m safety buffer</span>
              </div>

              <div className="p-3 rounded-xl bg-campus-navy text-white border border-campus-navy">
                <span className="text-[11px] text-slate-300 block">Leave Home At</span>
                <span className="font-bold text-base text-white block mt-0.5">
                  {formatClock(departureRecommendation.recommendedDeparture)}
                </span>
                <span className="text-[10px] text-teal-300 font-semibold block">
                  {departureRecommendation.minsUntilLeave > 0
                    ? `In ${departureRecommendation.minsUntilLeave} mins`
                    : 'Leave now!'}
                </span>
              </div>
            </div>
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
            {hasRealGps ? `${liveData?.direction || 'Moving'} • ${Math.round(liveLoc.speed || 0)} km/h` : studentCollegeName}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Scheduled Timings</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-base font-bold text-campus-navy truncate">
            {route?.morningPickupTime || '8:00 AM'} / {route?.eveningDepartureTime || '4:35 PM'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {route?.name || 'No route linked'}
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
            {isTripStarted
              ? targetStopLiveEta
                ? `${targetStopLiveEta.etaMinutes} Mins`
                : activeTrip?.nextStop?.etaMinutes !== undefined
                ? `${activeTrip.nextStop.etaMinutes} Mins`
                : 'Live'
              : 'Not Started'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {isTripStarted && targetStopLiveEta
              ? `Remaining: ${formatDistance(targetStopLiveEta.distanceMeters)}`
              : isTripStarted && activeTrip?.nextStop?.name
              ? `Next: ${activeTrip.nextStop.name}`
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
                {bus ? `${bus.busNumber} Route & ${isTripStarted ? 'Live Bus GPS' : 'Scheduled Route'}` : 'Route Preview'}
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
            stops={routeStops}
            roadGeometry={route?.roadGeometry || []}
            routeColor={route?.color || '#2563EB'}
            routingStatus={route?.routingStatus || 'ok'}
            routingError={route?.routingError || ''}
            busNumber={bus?.busNumber || 'BUS'}
            nextStopName={isTripStarted ? activeTrip?.nextStop?.name : ''}
            highlightStopName={targetStop?.name}
            currentStopOrder={isTripStarted ? activeTrip?.currentStopIndex || 0 : 0}
            height="350px"
          />
        </div>

        {/* Route Stops Card */}
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          <h2 className="font-bold text-sm text-campus-navy mb-3">
            Route Stop Sequence ({routeStops.length})
          </h2>
          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[350px] pr-1">
            {routeStops.length > 0 ? (
              routeStops.map((s, idx) => {
                const stopObj = s.stop || s;
                const isMyStop = targetStop && String(stopObj._id) === String(targetStop._id);
                const isCurrentNext = isTripStarted && stopObj.name === activeTrip?.nextStop?.name;
                const liveStopEta = upcomingStops.find((u) => String(u.stopId) === String(stopObj._id));

                return (
                  <div
                    key={stopObj._id || idx}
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
                        {s.order || idx + 1}. {stopObj.name}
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
                        ETA ~{liveStopEta.etaMinutes} min • {formatDistance(liveStopEta.distanceMeters)}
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
