import React, { useState, useEffect, useRef } from 'react';
import { busAPI, studentAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import UniversalMap from '../../components/UniversalMap';
import {
  Navigation,
  Bus,
  Clock,
  Compass,
  AlertTriangle,
  RefreshCw,
  MapPin,
  Search,
  WifiOff,
  CheckCircle2,
  User,
} from 'lucide-react';

function formatHeading(deg) {
  if (deg === null || deg === undefined) return 'N/A';
  const dirs = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
  return `${dirs[Math.round((deg % 360) / 45) % 8]} (${Math.round(deg)}°)`;
}

function formatDistance(meters) {
  if (meters === null || meters === undefined) return '—';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export default function LiveBusTracking() {
  const [buses, setBuses] = useState([]);
  const [busSearch, setBusSearch] = useState('');
  const [selectedBusId, setSelectedBusId] = useState(null);
  const [selectedStopId, setSelectedStopId] = useState(null);

  const [liveData, setLiveData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alertBanner, setAlertBanner] = useState(null);
  const selectedBusIdRef = useRef(null);

  useEffect(() => {
    loadInitialBuses();
  }, []);

  useEffect(() => {
    selectedBusIdRef.current = selectedBusId;
    if (!selectedBusId) return;

    fetchBusLiveStatus(selectedBusId);
    const socket = getSocket();
    socket.emit('join_bus', selectedBusId);

    const handleLocationUpdate = (loc) => {
      if (String(loc.busId) !== String(selectedBusIdRef.current)) return;
      setLiveData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          deviceStatus: 'online',
          status: 'on_trip',
          location: {
            latitude: loc.latitude,
            longitude: loc.longitude,
            speed: loc.speed,
            heading: loc.heading,
            updatedAt: loc.timestamp || new Date(),
          },
          direction: loc.direction || formatHeading(loc.heading),
          upcomingStops: loc.upcomingStops || prev.upcomingStops || [],
          trip: {
            ...(prev.trip || {}),
            status: loc.status || 'in_progress',
            nextStop: loc.nextStop || prev.trip?.nextStop,
            currentStopIndex: loc.currentStopIndex || prev.trip?.currentStopIndex,
            delayMinutes: loc.delayMinutes ?? prev.trip?.delayMinutes,
          },
        };
      });
    };

    const handleTripEvent = () => {
      if (selectedBusIdRef.current) {
        fetchBusLiveStatus(selectedBusIdRef.current);
      }
    };

    const handleDelay = (d) => {
      if (String(d.busId) === String(selectedBusIdRef.current)) {
        setAlertBanner({
          type: 'delay',
          message: `Trip delayed by ${d.delayMinutes} mins. Reason: ${d.reason || 'Traffic congestion'}`,
        });
      }
    };

    const handleApproaching = (appr) => {
      if (String(appr.busId) === String(selectedBusIdRef.current)) {
        setAlertBanner({
          type: 'approaching',
          message: `Bus is approaching ${appr.stopName} (${appr.distanceMeters} m away, ETA ~${appr.etaMinutes} min).`,
        });
      }
    };

    socket.on('bus_location_update', handleLocationUpdate);
    socket.on('trip_started', handleTripEvent);
    socket.on('trip_completed', handleTripEvent);
    socket.on('trip_delayed', handleDelay);
    socket.on('bus_approaching_stop', handleApproaching);

    // 8-second real-time polling backup for active trips
    const pollInterval = setInterval(() => {
      if (selectedBusIdRef.current) {
        fetchBusLiveStatus(selectedBusIdRef.current);
      }
    }, 8000);

    return () => {
      socket.emit('leave_bus', selectedBusId);
      socket.off('bus_location_update', handleLocationUpdate);
      socket.off('trip_started', handleTripEvent);
      socket.off('trip_completed', handleTripEvent);
      socket.off('trip_delayed', handleDelay);
      socket.off('bus_approaching_stop', handleApproaching);
      clearInterval(pollInterval);
    };
  }, [selectedBusId]);

  const loadInitialBuses = async () => {
    try {
      const [busesRes, myRes] = await Promise.all([
        busAPI.getAll(),
        studentAPI.getMyDashboard().catch(() => ({ data: { success: false } })),
      ]);

      if (busesRes.data.success) {
        setBuses(busesRes.data.buses);
        const myBusId = myRes.data?.bus?._id;
        const myStopId = myRes.data?.assignedStop?._id;
        if (myStopId) setSelectedStopId(myStopId);

        if (myBusId) {
          setSelectedBusId(myBusId);
        } else if (busesRes.data.buses.length > 0) {
          setSelectedBusId(busesRes.data.buses[0]._id);
        }
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchBusLiveStatus = async (busId) => {
    try {
      const res = await busAPI.getLiveLocation(busId);
      if (res.data.success) {
        setLiveData(res.data);
      }
    } catch (e) {
      console.warn('Error fetching live location:', e);
    }
  };

  const filteredBuses = buses.filter((b) => {
    if (!busSearch.trim()) return true;
    const term = busSearch.trim().toLowerCase();
    return (
      b.busNumber?.toLowerCase().includes(term) ||
      b.assignedRoute?.name?.toLowerCase().includes(term) ||
      b.assignedRoute?.startingLocation?.toLowerCase().includes(term)
    );
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-8 h-8 border-4 border-campus-royal border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const route = liveData?.route;
  const trip = liveData?.trip;
  const loc = liveData?.location;
  const hasRealGps = typeof loc?.latitude === 'number' && typeof loc?.longitude === 'number';
  const isLiveTrip = !!trip && ['in_progress', 'delayed'].includes(trip.status);
  const stops = route?.stops || [];
  const upcomingStops = liveData?.upcomingStops || [];
  const currentStopOrder = trip?.currentStopIndex || 0;

  // Selected stop distance & ETA lookup
  const selectedStopEntry = upcomingStops.find((u) => String(u.stopId) === String(selectedStopId));
  const selectedStopObj = stops.find((s) => String(s.stop?._id) === String(selectedStopId))?.stop;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <Navigation className="w-5 h-5 text-campus-royal" />
            Student Live Bus Tracking (Hyderabad)
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Track any Vasavi College of Engineering bus in real time using actual driver GPS telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs self-end sm:self-center">
          {isLiveTrip && hasRealGps ? (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Live GPS Active
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-600 border border-slate-200 rounded-full font-semibold">
              <WifiOff className="w-3.5 h-3.5" />
              GPS Offline (Trip Not Active)
            </span>
          )}
          <button
            onClick={() => selectedBusId && fetchBusLiveStatus(selectedBusId)}
            className="p-2 rounded-xl border border-campus-border hover:bg-slate-50 transition text-campus-muted"
            title="Refresh Telemetry"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Alert Banner */}
      {alertBanner && (
        <div className="p-3.5 rounded-2xl border bg-amber-50 border-amber-300 text-amber-900 flex items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{alertBanner.message}</span>
          </div>
          <button onClick={() => setAlertBanner(null)} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Bus Selector Sidebar + Live Map & Telemetry */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Left: Bus Search & Selector */}
        <div className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft flex flex-col max-h-[320px] lg:max-h-[680px]">
          <div className="relative mb-3">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={busSearch}
              onChange={(e) => setBusSearch(e.target.value)}
              placeholder="Search bus number or route..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredBuses.map((b) => {
              const isSelected = String(b._id) === String(selectedBusId);
              const isOnTrip = b.status === 'on_trip';
              return (
                <button
                  key={b._id}
                  type="button"
                  onClick={() => setSelectedBusId(b._id)}
                  className={`w-full text-left p-3 rounded-xl border transition text-xs ${
                    isSelected
                      ? 'border-campus-royal bg-blue-50/60 shadow-xs'
                      : 'border-campus-border hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-campus-navy">{b.busNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isOnTrip
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isOnTrip ? 'Live Trip' : 'Offline'}
                    </span>
                  </div>
                  <div className="text-[11px] text-campus-muted mt-1 line-clamp-1">
                    {b.assignedRoute?.name || 'Route Assigned'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Bus Info Cards + Hyderabad Road Map + Upcoming/Completed Stops */}
        <div className="lg:col-span-3 space-y-4">
          {/* Required Bus Information Grid */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Bus & Route</span>
                <span className="font-bold text-campus-navy block mt-0.5">{liveData?.busNumber || '—'}</span>
                <span className="text-[11px] text-campus-muted truncate block">{route?.name || '—'}</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Start → Destination</span>
                <span className="font-semibold text-campus-dark block mt-0.5 truncate">
                  {route?.startingLocation || '—'}
                </span>
                <span className="text-[11px] text-rose-700 font-semibold truncate block">→ VCE, Ibrahimbagh</span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Current Location & Dir</span>
                {hasRealGps ? (
                  <>
                    <span className="font-mono font-bold text-campus-navy block mt-0.5">
                      {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                    </span>
                    <span className="text-[11px] text-campus-teal font-semibold block">
                      {formatHeading(loc.heading)} • {Math.round(loc.speed || 0)} km/h
                    </span>
                  </>
                ) : (
                  <span className="font-semibold text-slate-500 block mt-0.5">
                    Awaiting Driver GPS
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Next Stop & ETA</span>
                <span className="font-bold text-campus-navy block mt-0.5 truncate">
                  {isLiveTrip && trip?.nextStop?.name ? trip.nextStop.name : 'Not On Active Trip'}
                </span>
                <span className="text-[11px] text-campus-teal font-semibold block">
                  {isLiveTrip && trip?.nextStop
                    ? `ETA: ${trip.nextStop.etaMinutes} min (${formatDistance(trip.nextStop.distanceMeters)})`
                    : `Driver: ${liveData?.driver?.user?.fullName || 'Assigned'}`}
                </span>
              </div>
            </div>

            {/* Last GPS Update & Selected Stop Distance Check */}
            <div className="mt-3 pt-3 border-t border-campus-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-campus-muted flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-campus-royal" />
                <span>
                  Last GPS Update:{' '}
                  <strong className="text-campus-dark">
                    {loc?.updatedAt
                      ? new Date(loc.updatedAt).toLocaleString()
                      : 'No live GPS signal transmitted yet'}
                  </strong>
                </span>
              </div>

              {stops.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-campus-muted shrink-0">Check ETA for stop:</span>
                  <select
                    value={selectedStopId || ''}
                    onChange={(e) => setSelectedStopId(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-campus-border bg-slate-50 text-xs font-medium max-w-[200px]"
                  >
                    <option value="">Select Stop...</option>
                    {stops.map((s) => (
                      <option key={s.stop?._id} value={s.stop?._id}>
                        {s.order}. {s.stop?.name}
                      </option>
                    ))}
                  </select>
                  {selectedStopEntry && hasRealGps && (
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-campus-teal font-bold text-[11px]">
                      {formatDistance(selectedStopEntry.distanceMeters)} • ~{selectedStopEntry.etaMinutes} min
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Hyderabad Road Map */}
          <UniversalMap
            busLocation={isLiveTrip && hasRealGps ? loc : null}
            stops={stops}
            roadGeometry={route?.roadGeometry || []}
            routeColor={route?.color || '#2563EB'}
            routingStatus={route?.routingStatus || 'ok'}
            routingError={route?.routingError || ''}
            busNumber={liveData?.busNumber || 'BUS'}
            nextStopName={isLiveTrip ? trip?.nextStop?.name : ''}
            highlightStopName={selectedStopObj?.name || ''}
            currentStopOrder={isLiveTrip ? currentStopOrder : 0}
            height="430px"
          />

          {/* Upcoming & Completed Stops List with ETAs */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
            <h2 className="text-sm font-bold text-campus-navy mb-3">
              Route Stops Status & Stop-by-Stop ETA ({stops.length} Stops)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {stops.map((s, idx) => {
                const st = s.stop;
                if (!st) return null;
                const order = s.order || idx + 1;
                const isCompleted = isLiveTrip && currentStopOrder > 0 && order < currentStopOrder;
                const isNext = isLiveTrip && trip?.nextStop?.name === st.name;
                const upcomingInfo = upcomingStops.find((u) => String(u.stopId) === String(st._id));

                return (
                  <div
                    key={st._id || idx}
                    onClick={() => setSelectedStopId(st._id)}
                    className={`p-3 rounded-xl border text-xs cursor-pointer transition ${
                      isNext
                        ? 'border-campus-teal bg-teal-50/50'
                        : isCompleted
                        ? 'border-slate-200 bg-slate-50 opacity-75'
                        : 'border-campus-border bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-campus-navy truncate">
                        {order}. {st.name}
                      </span>
                      {isCompleted ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700 shrink-0">
                          Completed
                        </span>
                      ) : isNext ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-campus-teal text-white shrink-0">
                          Next Stop
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-campus-muted shrink-0">
                          +{s.scheduledTimeOffsetMinutes || 0}m
                        </span>
                      )}
                    </div>
                    {upcomingInfo && isLiveTrip && hasRealGps && (
                      <div className="text-[11px] text-campus-royal font-semibold mt-1">
                        ETA: {upcomingInfo.etaMinutes} min • {formatDistance(upcomingInfo.distanceMeters)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
