import React, { useState, useEffect, useRef, useMemo } from 'react';
import { driverAPI, tripAPI, stopAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { getOrderedRouteSequence, getDefaultTravelDirection } from '../../utils/routeSequence';
import {
  Radio,
  Play,
  Square,
  Clock,
  ShieldAlert,
  Navigation,
  AlertTriangle,
  WifiOff,
  CheckCircle2,
  MapPin,
  ExternalLink,
  Compass,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  XCircle,
} from 'lucide-react';

export default function LiveLocationSharing() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [direction, setDirection] = useState(() =>
    new Date().getHours() >= 12 ? 'college_to_stops' : 'stops_to_college'
  );
  const [allStops, setAllStops] = useState([]);
  const [plannedStops, setPlannedStops] = useState([]);
  const [stopToInsertId, setStopToInsertId] = useState('');
  const [insertPositionIdx, setInsertPositionIdx] = useState('end');
  const [startingTrip, setStartingTrip] = useState(false);

  const [isSharing, setIsSharing] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [currentCoords, setCurrentCoords] = useState(null);
  const [lastEmittedTime, setLastEmittedTime] = useState(null);
  const [upcomingStops, setUpcomingStops] = useState([]);
  const [nextStopLive, setNextStopLive] = useState(null);
  const [etaAvailable, setEtaAvailable] = useState(false);
  const [etaMessage, setEtaMessage] = useState('');

  // Modals
  const [showDelayModal, setShowDelayModal] = useState(false);
  const [delayMinutes, setDelayMinutes] = useState('15');
  const [delayReason, setDelayReason] = useState('Heavy traffic congestion on Hyderabad route');
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [notifySms, setNotifySms] = useState(false);

  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyMessage, setEmergencyMessage] = useState('Vehicle breakdown / urgent assistance required');

  const watchIdRef = useRef(null);
  const intervalRef = useRef(null);
  const latestPosRef = useRef(null);
  const activeTripRef = useRef(null);
  const busRef = useRef(null);

  useEffect(() => {
    fetchData();
    stopAPI
      .getAll()
      .then((res) => res.data?.success && setAllStops(res.data.stops || []))
      .catch(() => {});

    const socket = getSocket();
    const onBusLoc = (loc) => {
      if (busRef.current && String(loc.busId) === String(busRef.current._id)) {
        if (loc.upcomingStops) setUpcomingStops(loc.upcomingStops);
        if (loc.nextStop) setNextStopLive(loc.nextStop);
        setEtaAvailable(Boolean(loc.etaAvailable));
        if (loc.etaMessage) setEtaMessage(loc.etaMessage);
      }
    };
    socket.on('bus_location_update', onBusLoc);

    return () => {
      socket.off('bus_location_update', onBusLoc);
      stopGpsWatch();
    };
  }, []);

  const fetchData = async () => {
    setLoadError('');
    try {
      const res = await driverAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        activeTripRef.current = res.data.activeTrip;
        busRef.current = res.data.bus;
        if (res.data.activeTrip?.nextStop) {
          setNextStopLive(res.data.activeTrip.nextStop);
        }
        if (Array.isArray(res.data.upcomingStops)) {
          setUpcomingStops(res.data.upcomingStops);
        }
        setEtaAvailable(Boolean(res.data.etaAvailable));
        if (res.data.etaMessage) {
          setEtaMessage(res.data.etaMessage);
        }

        const loc = res.data.bus?.currentLocation;
        if (res.data.activeTrip && loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
          setCurrentCoords(loc);
          setLastEmittedTime(loc.updatedAt ? new Date(loc.updatedAt) : null);
        } else {
          setCurrentCoords(null);
        }

        // Automatically start GPS tracking if a trip is active
        if (res.data.activeTrip && !watchIdRef.current) {
          getSocket().emit('join_bus', res.data.bus?._id);
          startGpsWatch(res.data.activeTrip, res.data.bus);
        }
      }
    } catch (e) {
      console.warn(e);
      setLoadError(e.response?.data?.message || 'Unable to load driver GPS dashboard.');
    } finally {
      setLoading(false);
    }
  };

  const emitLocation = async (tripObj, busObj, lat, lng, spd = 0, hdg = 0, accuracy = 10) => {
    const socket = getSocket();
    if (!tripObj?._id || !busObj?._id) return;

    const payload = {
      tripId: tripObj._id,
      busId: busObj._id,
      latitude: lat,
      longitude: lng,
      speed: spd,
      heading: hdg,
      accuracy,
      timestamp: new Date(),
    };

    if (socket.connected) {
      socket.emit('driver_location_update', payload);
    } else {
      // Reliable HTTP fallback if WebSocket drops
      try {
        const res = await tripAPI.updateLocation(tripObj._id, payload);
        if (res.data?.data) {
          if (res.data.data.upcomingStops) setUpcomingStops(res.data.data.upcomingStops);
          if (res.data.data.nextStop) setNextStopLive(res.data.data.nextStop);
        }
      } catch (err) {
        // Ignore transient network hiccup; next GPS interval retries
      }
    }
    setCurrentCoords({ latitude: lat, longitude: lng, speed: spd, heading: hdg, updatedAt: new Date() });
    setLastEmittedTime(new Date());
    setGpsError('');
  };

  const startGpsWatch = (tripObj = activeTripRef.current, busObj = busRef.current) => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    if (!tripObj?._id) return;

    stopGpsWatch();
    setGpsError('');
    setIsSharing(true);

    const handlePosition = (pos) => {
      const { latitude, longitude, speed, heading, accuracy } = pos.coords;
      const kmh = speed ? Math.round(speed * 3.6) : 0;
      const deg = heading || 0;
      latestPosRef.current = { latitude, longitude, kmh, deg, accuracy };
      emitLocation(tripObj, busObj, latitude, longitude, kmh, deg, accuracy || 10);
    };

    const handleError = (err) => {
      console.error('GPS Watch error:', err);
      if (err.code === 1) {
        setGpsError('GPS permission denied. Please allow location access in your browser settings to broadcast live bus position.');
      } else if (err.code === 2) {
        setGpsError('GPS signal currently unavailable. Ensure device location/GPS is turned on.');
      } else {
        setGpsError(`GPS timeout or error: ${err.message}`);
      }
      setIsSharing(false);
    };

    const id = navigator.geolocation.watchPosition(handlePosition, handleError, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 15000,
    });
    watchIdRef.current = id;

    // Periodic 7-second heartbeat update while trip is active
    intervalRef.current = setInterval(() => {
      navigator.geolocation.getCurrentPosition(handlePosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 8000,
      });
    }, 7000);
  };

  const stopGpsWatch = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsSharing(false);
  };

  useEffect(() => {
    if (!data?.route || data?.activeTrip) return;
    const seq = getOrderedRouteSequence(data.route, direction, data.college);
    setPlannedStops(
      seq.stops.map((s, idx) => ({
        stop: s.stop?._id || null,
        name: s.stop?.name || `Stop ${idx + 1}`,
        area: s.stop?.area || '',
        latitude: s.stop?.latitude,
        longitude: s.stop?.longitude,
        isIntermediate: false,
      }))
    );
  }, [data?.route, data?.college, data?.activeTrip, direction]);

  const handleAddIntermediateStop = () => {
    const picked = allStops.find((s) => String(s._id) === String(stopToInsertId));
    if (!picked) return;
    const entry = {
      stop: picked._id,
      name: picked.name,
      area: picked.area || '',
      latitude: picked.latitude,
      longitude: picked.longitude,
      isIntermediate: true,
    };
    setPlannedStops((prev) => {
      const next = prev.slice();
      if (insertPositionIdx === 'end' || Number(insertPositionIdx) >= next.length) {
        next.push(entry);
      } else {
        const idx = Math.max(0, Number(insertPositionIdx));
        next.splice(idx, 0, entry);
      }
      return next;
    });
    setStopToInsertId('');
  };

  const handleMovePlannedStop = (idx, delta) => {
    setPlannedStops((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = prev.slice();
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleRemovePlannedStop = (idx) => {
    setPlannedStops((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleStartTrip = async () => {
    if (!data?.bus?._id) {
      alert('No bus is currently assigned to your driver account.');
      return;
    }
    const tripType = direction === 'college_to_stops' ? 'evening_drop' : 'morning_pickup';
    setStartingTrip(true);
    try {
      const res = await tripAPI.start({
        busId: data.bus._id,
        tripType,
        direction,
        customStops: plannedStops.length >= 2 ? plannedStops : undefined,
      });
      if (res.data.success) {
        await fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error starting trip.');
    } finally {
      setStartingTrip(false);
    }
  };

  const handleCancelTrip = async () => {
    if (!data?.activeTrip?._id) return;
    if (!window.confirm('Cancel this active trip and notify students?')) return;
    stopGpsWatch();
    try {
      await tripAPI.cancel(data.activeTrip._id, { reason: 'Cancelled by driver' });
      setCurrentCoords(null);
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error cancelling trip.');
    }
  };

  const handleCompleteTrip = async () => {
    if (!data?.activeTrip?._id) return;
    if (!window.confirm('End this trip and stop live GPS sharing?')) return;
    stopGpsWatch();
    try {
      await tripAPI.complete(data.activeTrip._id);
      setCurrentCoords(null);
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error completing trip.');
    }
  };

  const handleReportDelay = async (e) => {
    e.preventDefault();
    if (!data?.activeTrip?._id) return;
    try {
      await tripAPI.reportDelay(data.activeTrip._id, {
        delayMinutes: Number(delayMinutes),
        reason: delayReason,
        notifyViaEmail: notifyEmail,
        notifyViaSms: notifySms,
      });
      setShowDelayModal(false);
      alert('Delay broadcasted to students and transport admin.');
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error reporting delay.');
    }
  };

  const handleReportEmergency = async () => {
    if (!data?.activeTrip?._id) return;
    try {
      await tripAPI.reportEmergency(data.activeTrip._id, {
        message: emergencyMessage,
      });
      setShowEmergencyModal(false);
      alert('Emergency SOS dispatched to VCE Transport Admin.');
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error sending emergency alert.');
    }
  };

  const activeTrip = data?.activeTrip;
  const bus = data?.bus;
  const route = data?.route;
  const effectiveDirection = activeTrip
    ? activeTrip.direction || getDefaultTravelDirection(activeTrip)
    : direction;
  const orderedRoute = useMemo(
    () => getOrderedRouteSequence(route, effectiveDirection, data?.college),
    [route, effectiveDirection, data?.college]
  );
  const stops = useMemo(() => {
    if (activeTrip) {
      if (activeTrip.customStops?.length >= 2) {
        return activeTrip.customStops.map((cs, i) => ({
          order: cs.order || i + 1,
          stop: {
            _id: cs.stop || `custom_${i}`,
            name: cs.name,
            area: cs.area || '',
            latitude: cs.latitude,
            longitude: cs.longitude,
          },
        }));
      }
      return orderedRoute.stops;
    }
    if (plannedStops.length > 0) {
      return plannedStops.map((ps, i) => ({
        order: i + 1,
        stop: {
          _id: ps.stop || `planned_${i}`,
          name: ps.name,
          area: ps.area || '',
          latitude: ps.latitude,
          longitude: ps.longitude,
        },
      }));
    }
    return orderedRoute.stops;
  }, [activeTrip, plannedStops, orderedRoute.stops]);

  const computedSegments = useMemo(() => {
    if (activeTrip?.routeSegments?.length > 0) return activeTrip.routeSegments;
    const pts = stops.map((s) => s.stop).filter((st) => st && Number.isFinite(Number(st.latitude)));
    const segs = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i];
      const b = pts[i + 1];
      segs.push({
        fromName: a.name,
        toName: b.name,
        instruction: `${i === 0 ? 'Starting Point' : `Stop ${i}`}: ${a.name} → ${
          i + 1 === pts.length - 1 ? 'Destination' : `Stop ${i + 1}`
        }: ${b.name}`,
        googleMapsUrl: `https://www.google.com/maps/dir/?api=1&origin=${a.latitude},${a.longitude}&destination=${b.latitude},${b.longitude}&travelmode=driving`,
      });
    }
    return segs;
  }, [activeTrip?.routeSegments, stops]);

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading driver GPS console..." />;
  }

  if (loadError) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-4">
        <span>{loadError}</span>
        <button
          type="button"
          onClick={fetchData}
          className="px-4 py-2 rounded-xl bg-campus-navy text-white font-semibold shrink-0"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-campus-royal text-[11px] font-bold mb-1">
            <Radio className="w-3.5 h-3.5" />
            Driver Real-Time GPS Broadcast ({data?.college?.collegeName || 'Campus Bus Mate'})
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy">
            {bus?.busNumber || 'No Bus Assigned'} • {route?.name || 'Assigned Route'}
          </h1>
          <p className="text-xs text-campus-muted">
            Trip Status:{' '}
            <strong className="text-campus-dark">
              {activeTrip ? `Active (${activeTrip.tripType?.replace('_', ' ')})` : 'Idle — Ready to Start'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {activeTrip ? (
            <>
              <button
                onClick={() => setShowDelayModal(true)}
                className="flex-1 md:flex-none px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Clock className="w-4 h-4" />
                Report Delay
              </button>

              <button
                onClick={() => setShowEmergencyModal(true)}
                className="flex-1 md:flex-none px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <ShieldAlert className="w-4 h-4" />
                SOS Alert
              </button>

              <button
                onClick={handleCancelTrip}
                className="flex-1 md:flex-none px-3.5 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <XCircle className="w-4 h-4" />
                Cancel Trip
              </button>

              <button
                onClick={handleCompleteTrip}
                className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Square className="w-4 h-4" />
                End Trip & Stop GPS
              </button>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-campus-border text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setDirection('stops_to_college')}
                  className={`px-3 py-2 rounded-lg transition ${
                    direction === 'stops_to_college'
                      ? 'bg-white text-campus-navy shadow-xs'
                      : 'text-campus-muted'
                  }`}
                >
                  End Stop → College
                </button>
                <button
                  type="button"
                  onClick={() => setDirection('college_to_stops')}
                  className={`px-3 py-2 rounded-lg transition ${
                    direction === 'college_to_stops'
                      ? 'bg-white text-campus-navy shadow-xs'
                      : 'text-campus-muted'
                  }`}
                >
                  College → End Stop
                </button>
              </div>
              <button
                onClick={handleStartTrip}
                disabled={startingTrip || !bus}
                className="px-5 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                {startingTrip ? 'Starting Trip...' : 'Start Trip & Auto-Share GPS'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* GPS Status Card */}
      {activeTrip && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isSharing ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
              }`}
            >
              {isSharing ? <Navigation className="w-5 h-5 animate-pulse" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-campus-navy">
                {isSharing
                  ? 'Live Device GPS Broadcasting (Every 7s)'
                  : 'GPS Signal Paused / Permission Needed'}
              </h2>
              <p className="text-[11px] text-campus-muted mt-0.5">
                {gpsError ? (
                  <span className="text-rose-600 font-semibold">{gpsError}</span>
                ) : currentCoords ? (
                  <span>
                    Current: {currentCoords.latitude?.toFixed(5)}, {currentCoords.longitude?.toFixed(5)} • Speed:{' '}
                    {Math.round(currentCoords.speed || 0)} km/h
                  </span>
                ) : (
                  'Waiting for device GPS fix from browser Geolocation API...'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
            <div>
              <span className="text-[11px] text-campus-muted block">Last GPS Sync</span>
              <span className="font-mono font-bold text-campus-dark">
                {lastEmittedTime ? lastEmittedTime.toLocaleTimeString() : 'Waiting...'}
              </span>
            </div>
            {!isSharing && (
              <button
                onClick={() => startGpsWatch()}
                className="px-4 py-2 rounded-xl bg-campus-royal text-white text-xs font-bold"
              >
                Enable GPS
              </button>
            )}
          </div>
        </div>
      )}

      {/* Intelligent Driver Navigation & Next Stop Panel */}
      {activeTrip ? (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-campus-teal">
                Next Scheduled Stop Navigation
              </span>
              <h3 className="text-base font-bold text-campus-navy mt-0.5">
                {nextStopLive?.name || activeTrip.nextStop?.name || stops[0]?.stop?.name || 'Route Destination'}
              </h3>
              <p className="text-xs text-campus-muted mt-0.5">
                {etaAvailable && nextStopLive?.distanceMeters !== null && nextStopLive?.distanceMeters !== undefined ? (
                  <>
                    Distance:{' '}
                    <strong className="text-campus-dark">
                      {nextStopLive.distanceMeters < 1000
                        ? `${nextStopLive.distanceMeters} m`
                        : `${(nextStopLive.distanceMeters / 1000).toFixed(2)} km`}
                    </strong>{' '}
                    • Est. Arrival:{' '}
                    <strong className="text-campus-royal">{nextStopLive.etaMinutes} min</strong>
                  </>
                ) : (
                  <span className="text-amber-700">
                    {etaMessage || 'Live Google Maps ETA unavailable (configure Google Maps API key)'}
                  </span>
                )}
                {upcomingStops[0]?.directionLabel ? ` • Bearing ${upcomingStops[0].directionLabel}` : ''}
              </p>
            </div>
            {(() => {
              const tgt =
                upcomingStops[0] ||
                stops.find((s) => s.stop?.name === (nextStopLive?.name || activeTrip.nextStop?.name))?.stop;
              if (!tgt?.latitude || !tgt?.longitude) return null;
              const navHref = `https://www.google.com/maps/dir/?api=1&destination=${tgt.latitude},${tgt.longitude}&travelmode=driving`;
              return (
                <a
                  href={navHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition inline-flex items-center gap-1.5 self-start sm:self-center"
                >
                  <Compass className="w-4 h-4" />
                  Directions to Next Stop
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              );
            })()}
          </div>

          {upcomingStops.length > 0 && (
            <div className="pt-3 border-t border-campus-border">
              <div className="text-[11px] font-semibold text-campus-muted mb-2">
                Remaining Stops ({upcomingStops.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {upcomingStops.map((u, i) => (
                  <div
                    key={u.stopId || i}
                    className={`px-3 py-1.5 rounded-xl border text-xs ${
                      i === 0
                        ? 'border-campus-teal bg-teal-50/70 text-teal-900 font-bold'
                        : 'border-campus-border bg-slate-50 text-campus-dark'
                    }`}
                  >
                    {u.order}. {u.name}
                    {etaAvailable && Number.isFinite(u.etaMinutes) ? ` • ~${u.etaMinutes}m` : ''}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-slate-50 p-4 rounded-2xl border border-campus-border text-xs text-campus-muted flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-campus-royal shrink-0" />
            <span>
              <strong>Trip Not Started:</strong> Morning Pickup at{' '}
              <strong className="text-campus-navy">{route?.morningPickupTime || '8:00 AM'}</strong> • Evening Return at{' '}
              <strong className="text-campus-navy">{route?.eveningDepartureTime || '4:35 PM'}</strong>
            </span>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">Live GPS begins when you start the trip.</span>
        </div>
      )}

      {/* Driver Pre-Trip Intermediate Stop Builder & Segment Directions (Module 3 Task 8) */}
      {!activeTrip && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-campus-navy">
                Trip Stop Sequence & Intermediate Stops ({plannedStops.length})
              </h2>
              <p className="text-xs text-campus-muted">
                Selected direction: <strong>{direction === 'college_to_stops' ? 'College → End Stop' : 'End Stop → College'}</strong>. Add intermediate stops before starting.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-semibold text-campus-dark mb-1">Add Intermediate Stop</label>
              <SearchableSelect
                options={allStops}
                value={stopToInsertId}
                onChange={setStopToInsertId}
                placeholder="Search any bus stop to insert..."
                getOptionValue={(s) => s._id}
                getOptionLabel={(s) => `${s.name}${s.area ? ` (${s.area})` : ''}`}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-campus-dark mb-1">Insert Position</label>
              <select
                value={insertPositionIdx}
                onChange={(e) => setInsertPositionIdx(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border bg-slate-50"
              >
                <option value="end">At End</option>
                {plannedStops.map((ps, idx) => (
                  <option key={idx} value={idx}>
                    Before Stop {idx + 1} ({ps.name})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <button
                type="button"
                onClick={handleAddIntermediateStop}
                disabled={!stopToInsertId}
                className="w-full px-3 py-2 rounded-xl bg-campus-navy hover:bg-campus-royal text-white text-xs font-bold disabled:opacity-40 flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Insert Stop
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {plannedStops.map((ps, idx) => (
              <div
                key={`${ps.stop || ps.name}_${idx}`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs ${
                  ps.isIntermediate
                    ? 'bg-blue-50 border-campus-royal text-campus-navy font-semibold'
                    : 'bg-slate-50 border-campus-border text-campus-dark'
                }`}
              >
                <span className="font-bold">{idx + 1}.</span>
                <span>{ps.name}</span>
                <button
                  type="button"
                  onClick={() => handleMovePlannedStop(idx, -1)}
                  disabled={idx === 0}
                  className="p-0.5 text-slate-500 hover:text-campus-navy disabled:opacity-30"
                  title="Move Up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMovePlannedStop(idx, 1)}
                  disabled={idx === plannedStops.length - 1}
                  className="p-0.5 text-slate-500 hover:text-campus-navy disabled:opacity-30"
                  title="Move Down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                {ps.isIntermediate && (
                  <button
                    type="button"
                    onClick={() => handleRemovePlannedStop(idx)}
                    className="p-0.5 text-rose-500 hover:text-rose-700"
                    title="Remove Intermediate Stop"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Segment-by-Segment Route Directions (Starting point -> Stop 1 -> ... -> Destination) */}
      {computedSegments.length > 0 && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft space-y-2.5">
          <h2 className="text-sm font-bold text-campus-navy">
            Segment-by-Segment Route Directions ({computedSegments.length} Legs)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {computedSegments.map((seg, i) => (
              <div
                key={i}
                className="p-3 rounded-xl border border-campus-border bg-slate-50/60 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-campus-navy truncate">
                    Leg {i + 1}: {seg.fromName} → {seg.toName}
                  </div>
                  {(seg.distanceText || seg.durationText) && (
                    <div className="text-[11px] text-campus-teal font-medium">
                      {seg.distanceText} {seg.durationText ? `• ${seg.durationText}` : ''}
                    </div>
                  )}
                </div>
                {seg.googleMapsUrl && (
                  <a
                    href={seg.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-white border border-campus-border hover:border-campus-royal text-campus-royal font-semibold text-[11px] inline-flex items-center gap-1 shrink-0"
                  >
                    Turn-by-Turn <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hyderabad Road Map */}
      <UniversalMap
        busLocation={activeTrip && currentCoords ? currentCoords : null}
        stops={stops}
        roadGeometry={orderedRoute.roadGeometry || []}
        routeColor={route?.color || '#2563EB'}
        routingStatus={route?.routingStatus || 'ok'}
        routingError={route?.routingError || ''}
        busNumber={bus?.busNumber || 'VCE'}
        nextStopName={activeTrip ? nextStopLive?.name || activeTrip?.nextStop?.name : ''}
        contextKey={`${bus?._id || 'drv'}:${effectiveDirection}`}
        height="440px"
      />

      {/* Report Delay Modal */}
      {showDelayModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-campus-border">
            <div className="flex items-center gap-2 text-amber-600 mb-2 font-bold text-sm">
              <Clock className="w-5 h-5" />
              Report Transit Delay
            </div>
            <p className="text-xs text-campus-muted mb-4">
              Dispatches delay alert to students assigned to {bus?.busNumber}.
            </p>

            <form onSubmit={handleReportDelay} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">
                  Expected Delay (Minutes)
                </label>
                <input
                  type="number"
                  min="5"
                  max="120"
                  required
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Reason for Delay</label>
                <textarea
                  rows="3"
                  required
                  value={delayReason}
                  onChange={(e) => setDelayReason(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                ></textarea>
              </div>

              <div className="space-y-2 pt-2 border-t border-campus-border text-xs">
                <label className="flex items-center gap-2 text-campus-dark cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.checked)}
                    className="rounded text-campus-royal"
                  />
                  <span>Send Email Notification (Nodemailer)</span>
                </label>
                <label className="flex items-center gap-2 text-campus-dark cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifySms}
                    onChange={(e) => setNotifySms(e.target.checked)}
                    className="rounded text-campus-royal"
                  />
                  <span>Send SMS Notification (MSG91)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowDelayModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                >
                  Broadcast Delay
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Emergency SOS Modal */}
      {showEmergencyModal && (
        <div className="fixed inset-0 bg-rose-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-rose-200">
            <div className="flex items-center gap-2 text-rose-600 mb-2 font-bold text-base">
              <ShieldAlert className="w-6 h-6" />
              CONFIRM EMERGENCY / SOS BROADCAST
            </div>
            <p className="text-xs text-rose-700 bg-rose-50 p-3 rounded-xl border border-rose-200 mb-4 font-medium">
              Immediately triggers an urgent alert on the VCE Transport Admin dashboard and sends SMS/email alerts.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">
                  Emergency Nature / Message
                </label>
                <input
                  type="text"
                  value={emergencyMessage}
                  onChange={(e) => setEmergencyMessage(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEmergencyModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReportEmergency}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-card"
                >
                  CONFIRM & DISPATCH SOS
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
