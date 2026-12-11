import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { busAPI, studentAPI, collegeAPI, routeAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { smartFuzzyFilter } from '../../utils/fuzzySearch';
import { getOrderedRouteSequence, getDefaultTravelDirection } from '../../utils/routeSequence';
import {
  Navigation,
  Clock,
  AlertTriangle,
  RefreshCw,
  Search,
  WifiOff,
  Building2,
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
  const { user } = useAuth();
  const isStudentRole = user?.role === 'student';
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCollegeParam = isStudentRole ? '' : searchParams.get('collegeId') || '';
  const initialBusParam = searchParams.get('busId') || '';

  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState(initialCollegeParam);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteFilter, setSelectedRouteFilter] = useState('');
  const [stopFilter, setStopFilter] = useState('');
  const [buses, setBuses] = useState([]);
  const [busSearch, setBusSearch] = useState('');

  const [selectedBusId, setSelectedBusId] = useState(initialBusParam || null);
  const [selectedStopId, setSelectedStopId] = useState(null);

  const [liveData, setLiveData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [alertBanner, setAlertBanner] = useState(null);
  const selectedBusIdRef = useRef(null);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    if (!loading) {
      fetchCollegeData(selectedCollegeId);
    }
  }, [selectedCollegeId]);

  useEffect(() => {
    selectedBusIdRef.current = selectedBusId;
    if (!selectedBusId) {
      setLiveData(null);
      return;
    }

    fetchBusLiveStatus(selectedBusId);
    const socket = getSocket();
    socket.emit('join_bus', selectedBusId);

    const handleLocationUpdate = (loc) => {
      if (String(loc.busId) !== String(selectedBusIdRef.current)) return;
      setLiveData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          tripStarted: true,
          hasLiveGps: true,
          gpsStatus: loc.gpsStatus || 'live',
          etaReliable: loc.etaReliable !== false,
          etaAvailable: Boolean(loc.etaAvailable),
          etaMessage: loc.etaMessage || prev.etaMessage || null,
          passedStopIds: loc.passedStopIds || prev.passedStopIds || [],
          tripDirection: loc.travelDirection || prev.tripDirection,
          customStops: loc.customStops || prev.customStops || [],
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
            direction: loc.travelDirection || prev.trip?.direction,
            customStops: loc.customStops || prev.trip?.customStops,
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
    socket.on('trip_cancelled', handleTripEvent);
    socket.on('trip_route_updated', handleTripEvent);
    socket.on('trip_delayed', handleDelay);
    socket.on('bus_approaching_stop', handleApproaching);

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
      socket.off('trip_cancelled', handleTripEvent);
      socket.off('trip_route_updated', handleTripEvent);
      socket.off('trip_delayed', handleDelay);
      socket.off('bus_approaching_stop', handleApproaching);
      clearInterval(pollInterval);
    };
  }, [selectedBusId, selectedStopId]);

  const loadInitialData = async () => {
    try {
      const [colRes, myRes] = await Promise.all([
        collegeAPI.getAll(),
        studentAPI.getMyDashboard().catch(() => ({ data: { success: false } })),
      ]);

      if (colRes.data.success) {
        setColleges(colRes.data.colleges || []);
      }

      const defaultCollegeId =
        initialCollegeParam ||
        myRes.data?.college?._id ||
        myRes.data?.student?.collegeId?._id ||
        '';
      if (defaultCollegeId) {
        setSelectedCollegeId(String(defaultCollegeId));
      }

      const myStopId = myRes.data?.assignedStop?._id;
      if (myStopId) setSelectedStopId(myStopId);

      const params = defaultCollegeId ? { collegeId: defaultCollegeId } : {};
      const [busesRes, routesRes] = await Promise.all([
        busAPI.getAll(params),
        routeAPI.getAll(params),
      ]);

      if (routesRes.data.success) setRoutes(routesRes.data.routes || []);
      if (busesRes.data.success) {
        const list = busesRes.data.buses || [];
        setBuses(list);
        if (initialBusParam && list.some((b) => String(b._id) === String(initialBusParam))) {
          setSelectedBusId(initialBusParam);
        } else if (myRes.data?.bus?._id && list.some((b) => String(b._id) === String(myRes.data.bus._id))) {
          setSelectedBusId(myRes.data.bus._id);
        } else if (list.length > 0) {
          setSelectedBusId(list[0]._id);
        }
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchCollegeData = async (collegeId) => {
    try {
      const params = collegeId ? { collegeId } : {};
      const [busesRes, routesRes] = await Promise.all([
        busAPI.getAll(params),
        routeAPI.getAll(params),
      ]);

      if (routesRes.data.success) setRoutes(routesRes.data.routes || []);
      setSelectedRouteFilter('');
      setStopFilter('');

      if (busesRes.data.success) {
        const list = busesRes.data.buses || [];
        setBuses(list);
        if (list.length > 0) {
          setSelectedBusId((prev) =>
            list.some((b) => String(b._id) === String(prev)) ? prev : list[0]._id
          );
        } else {
          setSelectedBusId(null);
        }
      }
    } catch (e) {
      console.warn(e);
    }
  };

  const fetchBusLiveStatus = async (busId) => {
    try {
      const res = await busAPI.getLiveLocation(busId, {
        stopId: selectedStopId || undefined,
      });
      if (res.data.success) {
        setLiveData(res.data);
      }
    } catch (e) {
      console.warn('Error fetching live location:', e);
    }
  };

  const handleManualRefresh = async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    setRefreshing(true);
    try {
      const params = selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const tasks = [busAPI.getAll(params).then((r) => r.data?.success && setBuses(r.data.buses || []))];
      if (selectedBusIdRef.current) {
        tasks.push(fetchBusLiveStatus(selectedBusIdRef.current));
      }
      await Promise.all(tasks);
    } catch (e) {
      console.warn('Refresh telemetry error:', e);
    } finally {
      setRefreshing(false);
      refreshInFlightRef.current = false;
    }
  };

  // Mutually exclusive Route vs Stop filters (selecting one clears the other)
  const handleRouteFilterChange = (val) => {
    setSelectedRouteFilter(val);
    if (val) setStopFilter('');
  };

  const handleStopFilterChange = (val) => {
    setStopFilter(val);
    if (val) setSelectedRouteFilter('');
  };

  const availableStopsForFilter = useMemo(() => {
    const map = new Map();
    buses.forEach((b) => {
      (b.assignedRoute?.stops || []).forEach((s) => {
        if (s.stop?._id) {
          map.set(String(s.stop._id), s.stop);
        }
      });
    });
    return Array.from(map.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [buses]);

  const filteredBuses = useMemo(() => {
    const preFiltered = buses.filter((b) => {
      if (selectedRouteFilter) {
        return String(b.assignedRoute?._id) === String(selectedRouteFilter);
      }
      if (stopFilter) {
        return (b.assignedRoute?.stops || []).some(
          (s) => String(s.stop?._id || s.stop) === String(stopFilter)
        );
      }
      return true;
    });

    if (!busSearch.trim()) return preFiltered;

    return smartFuzzyFilter(preFiltered, busSearch, [
      { name: 'busNumber', weight: 2.5 },
      { name: 'registrationNumber', weight: 2 },
      { name: 'assignedRoute.name', weight: 1.8 },
      { name: 'assignedRoute.startingLocation', weight: 1.4 },
      { name: 'collegeId.collegeName', weight: 1.2 },
      {
        name: 'stops',
        weight: 1.6,
        getFn: (b) =>
          (b.assignedRoute?.stops || []).flatMap((s) => [s.stop?.name || '', s.stop?.area || '']),
      },
    ]);
  }, [buses, selectedRouteFilter, stopFilter, busSearch]);

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading live bus telemetry..." />;
  }

  const route = liveData?.route;
  const trip = liveData?.trip;
  const isLiveTrip = Boolean(liveData?.tripStarted || (trip && ['in_progress', 'delayed'].includes(trip.status)));
  const effectiveDirection =
    liveData?.tripDirection ||
    trip?.direction ||
    (trip?.tripType === 'evening_drop'
      ? 'college_to_stops'
      : liveData?.scheduleStatus?.travelDirection || getDefaultTravelDirection(trip));

  const orderedRoute = getOrderedRouteSequence(route, effectiveDirection, liveData?.college);
  const activeCustomStops =
    isLiveTrip && Array.isArray(liveData?.customStops) && liveData.customStops.length >= 2
      ? liveData.customStops.map((cs, i) => ({
          order: i + 1,
          stop: {
            _id: cs.stop || `custom_${i}`,
            name: cs.name,
            area: cs.area || '',
            latitude: cs.latitude,
            longitude: cs.longitude,
          },
        }))
      : null;
  const stops = activeCustomStops || orderedRoute.stops;
  const etaAvailable = Boolean(liveData?.etaAvailable);
  const passedStopIdSet = new Set((liveData?.passedStopIds || []).map(String));

  const loc = isLiveTrip ? liveData?.location : null;
  const gpsStatus = liveData?.gpsStatus || (isLiveTrip ? 'offline' : 'offline');
  const hasRealGps = Boolean(
    isLiveTrip &&
      liveData?.etaReliable !== false &&
      gpsStatus !== 'offline' &&
      typeof loc?.latitude === 'number' &&
      typeof loc?.longitude === 'number'
  );
  const upcomingStops = hasRealGps ? liveData?.upcomingStops || [] : [];
  const currentStopOrder = hasRealGps ? trip?.currentStopIndex || 0 : 0;
  const scheduleStatus = liveData?.scheduleStatus || null;
  const busDepartedToday = Boolean(scheduleStatus?.busDeparted && !hasRealGps);

  const selectedStopEntry = upcomingStops.find((u) => String(u.stopId) === String(selectedStopId));
  const selectedStopObj = stops.find((s) => String(s.stop?._id) === String(selectedStopId))?.stop;
  const studentCollegeName =
    colleges.find((c) => String(c._id) === String(selectedCollegeId))?.collegeName ||
    user?.collegeName ||
    liveData?.college?.collegeName ||
    'Your College';

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <Navigation className="w-5 h-5 text-campus-royal" />
            {isStudentRole ? `${studentCollegeName} Live Bus Tracking` : 'College Bus Search & Live Tracking'}
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            {isStudentRole
              ? 'Search and track authorized buses and routes for your college in real time.'
              : 'Search and filter buses by college, route, bus number, or bus stop.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs self-end sm:self-center">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-campus-navy border border-campus-border font-semibold">
            {effectiveDirection === 'college_to_stops' ? 'College → End Stop' : 'End Stop → College'}
          </span>

          {busDepartedToday ? (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-full font-bold">
              Bus Already Departed
            </span>
          ) : hasRealGps ? (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              {gpsStatus === 'stale' ? 'Live GPS (Delayed Signal)' : 'Live GPS Active'}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-600 border border-slate-200 rounded-full font-semibold">
              <WifiOff className="w-3.5 h-3.5" />
              {isLiveTrip ? 'GPS Outdated' : 'GPS Offline (Trip Not Active)'}
            </span>
          )}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl border border-campus-border hover:bg-slate-50 transition text-campus-muted disabled:opacity-60"
            title="Refresh Telemetry"
            aria-label="Refresh Telemetry"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-campus-royal' : ''}`} />
          </button>
        </div>
      </div>

      {/* Multi-College & Mutually-Exclusive Route/Stop Filters Card */}
      <div className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-campus-muted mb-1 flex items-center gap-1">
              <Building2 className="w-3 h-3 text-campus-royal" />
              College
            </label>
            {isStudentRole ? (
              <div className="px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 font-semibold text-campus-navy truncate">
                {studentCollegeName}
              </div>
            ) : (
              <SearchableSelect
                options={colleges}
                value={selectedCollegeId}
                onChange={(val) => {
                  setSelectedCollegeId(val);
                  setSearchParams(val ? { collegeId: val } : {});
                }}
                allowClear
                clearLabel="All Colleges"
                placeholder="All Colleges"
                searchPlaceholder="Search college..."
              />
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-campus-muted mb-1">
              Filter by Route {selectedRouteFilter && <span className="text-campus-royal font-bold">(Active)</span>}
            </label>
            <SearchableSelect
              options={routes}
              value={selectedRouteFilter}
              onChange={handleRouteFilterChange}
              allowClear
              clearLabel="All Routes"
              placeholder="All Routes"
              searchPlaceholder="Search route..."
              getOptionValue={(r) => r._id}
              getOptionLabel={(r) => r.name || r.code}
              getOptionSubLabel={(r) => r.startingLocation}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-campus-muted mb-1">
              Filter by Bus Stop {stopFilter && <span className="text-campus-teal font-bold">(Active)</span>}
            </label>
            <SearchableSelect
              options={availableStopsForFilter}
              value={stopFilter}
              onChange={handleStopFilterChange}
              allowClear
              clearLabel="All Bus Stops"
              placeholder="All Bus Stops"
              searchPlaceholder="Search stop (typos supported)..."
              getOptionValue={(s) => s._id}
              getOptionLabel={(s) => s.name}
              getOptionSubLabel={(s) => s.area}
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-campus-muted mb-1">Smart Fuzzy Search</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={busSearch}
                onChange={(e) => setBusSearch(e.target.value)}
                placeholder="Bus no, route, or Gachibowly..."
                className="w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:border-campus-royal"
              />
            </div>
          </div>
        </div>
        {(selectedRouteFilter || stopFilter) && (
          <div className="text-[11px] text-campus-muted flex items-center justify-between pt-1">
            <span>
              Filtering exclusively by{' '}
              <strong className="text-campus-navy">
                {selectedRouteFilter ? 'Route' : 'Bus Stop'}
              </strong>{' '}
              (selecting the other automatically switches filters).
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedRouteFilter('');
                setStopFilter('');
              }}
              className="text-campus-royal font-semibold hover:underline"
            >
              Clear Active Filter
            </button>
          </div>
        )}
      </div>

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

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* Left: Matching Buses */}
        <div className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft flex flex-col max-h-[340px] lg:max-h-[680px]">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold text-campus-navy">Available Buses</span>
            <span className="text-[11px] font-semibold text-campus-muted">{filteredBuses.length} found</span>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredBuses.length === 0 ? (
              <div className="text-center py-8 text-xs text-campus-muted">
                No buses match the selected filter or search term.
              </div>
            ) : (
              filteredBuses.map((b) => {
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
                      {b.assignedRoute?.name || 'No route assigned'}
                    </div>
                    {b.collegeId?.collegeName && (
                      <div className="text-[10px] text-campus-teal font-semibold mt-0.5 truncate">
                        {b.collegeId.collegeName}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Bus Info Cards + Map + Stops */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Bus & College</span>
                <span className="font-bold text-campus-navy block mt-0.5">{liveData?.busNumber || '—'}</span>
                <span className="text-[11px] text-campus-teal font-semibold truncate block">
                  {liveData?.college?.collegeName || '—'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Start → Destination</span>
                <span className="font-semibold text-campus-dark block mt-0.5 truncate">
                  {orderedRoute.startingLocation || route?.startingLocation || '—'}
                </span>
                <span className="text-[11px] text-rose-700 font-semibold truncate block">
                  → {orderedRoute.destination || route?.destination || liveData?.college?.collegeName || 'Campus'}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Current Location & Dir</span>
                {hasRealGps ? (
                  <>
                    <span className="font-mono font-bold text-campus-navy block mt-0.5">
                      {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                    </span>
                    <span className="text-[11px] text-campus-teal font-semibold block">
                      {formatHeading(loc.heading)}
                    </span>
                  </>
                ) : (
                  <span className="font-semibold text-slate-500 block mt-0.5">
                    {busDepartedToday ? 'Bus Left Today' : isLiveTrip ? liveData?.gpsMessage || 'GPS Outdated' : 'Awaiting Driver GPS'}
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-campus-border">
                <span className="text-[11px] text-campus-muted block">Next Stop & ETA</span>
                <span className="font-bold text-campus-navy block mt-0.5 truncate">
                  {hasRealGps && trip?.nextStop?.name
                    ? trip.nextStop.name
                    : busDepartedToday
                    ? 'Bus Already Departed'
                    : isLiveTrip
                    ? 'GPS Signal Outdated'
                    : 'Not On Active Trip'}
                </span>
                <span className="text-[11px] text-campus-teal font-semibold block truncate">
                  {hasRealGps && trip?.nextStop
                    ? etaAvailable && Number.isFinite(trip.nextStop.etaMinutes)
                      ? `Google ETA: ${trip.nextStop.etaMinutes} min (${formatDistance(trip.nextStop.distanceMeters)})`
                      : liveData?.etaMessage || 'Google Maps ETA unavailable'
                    : `Driver: ${liveData?.driver?.user?.fullName || 'Assigned'}`}
                </span>
              </div>
            </div>

            <div className="mt-3 pt-3 border-t border-campus-border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="text-campus-muted flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-campus-royal" />
                <span>
                  Last GPS Update:{' '}
                  <strong className="text-campus-dark">
                    {loc?.updatedAt ? new Date(loc.updatedAt).toLocaleString() : 'No live GPS signal transmitted yet'}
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
                      <option key={`${s.stop?._id}_${s.order}`} value={s.stop?._id}>
                        {s.order}. {s.stop?.name}
                      </option>
                    ))}
                  </select>
                  {selectedStopEntry && hasRealGps && etaAvailable && Number.isFinite(selectedStopEntry.etaMinutes) && (
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-campus-teal font-bold text-[11px]">
                      {formatDistance(selectedStopEntry.distanceMeters)} • ~{selectedStopEntry.etaMinutes} min
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <UniversalMap
            busLocation={hasRealGps ? loc : null}
            busMeta={{
              registrationNumber: liveData?.registrationNumber,
              routeName: route?.name,
              driverName: liveData?.driver?.user?.fullName,
              direction: liveData?.direction || (hasRealGps ? formatHeading(loc.heading) : ''),
            }}
            stops={stops}
            roadGeometry={orderedRoute.roadGeometry || []}
            routeColor={route?.color || '#2563EB'}
            routingStatus={route?.routingStatus || 'ok'}
            routingError={route?.routingError || ''}
            busNumber={liveData?.busNumber || 'BUS'}
            nextStopName={hasRealGps ? trip?.nextStop?.name : ''}
            highlightStopName={selectedStopObj?.name || ''}
            currentStopOrder={hasRealGps ? currentStopOrder : 0}
            contextKey={`${selectedBusId}:${effectiveDirection}`}
            height="430px"
          />

          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-campus-navy">
                Route Stops Sequence ({stops.length} Stops)
              </h2>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded bg-slate-100 text-campus-dark">
                {effectiveDirection === 'college_to_stops' ? 'College → Stops' : 'Stops → College'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {stops.map((s, idx) => {
                const st = s.stop;
                if (!st) return null;
                const order = s.order || idx + 1;
                const isCompleted =
                  hasRealGps && (passedStopIdSet.has(String(st._id)) || (currentStopOrder > 0 && order < currentStopOrder));
                const isNext = hasRealGps && trip?.nextStop?.name === st.name;
                const upcomingInfo = upcomingStops.find((u) => String(u.stopId) === String(st._id));

                return (
                  <div
                    key={`${st._id || idx}_${order}`}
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
                          #{order}
                        </span>
                      )}
                    </div>
                    {upcomingInfo && hasRealGps && (
                      <div className="text-[11px] text-campus-royal font-semibold mt-1">
                        {etaAvailable && Number.isFinite(upcomingInfo.etaMinutes) ? (
                          <>
                            ETA: {upcomingInfo.etaMinutes} min (
                            {new Date(upcomingInfo.estimatedArrivalIso).toLocaleTimeString([], {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                            ) • {formatDistance(upcomingInfo.distanceMeters)}
                          </>
                        ) : (
                          <span className="text-amber-700">{liveData?.etaMessage || 'Live Google ETA unavailable'}</span>
                        )}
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
