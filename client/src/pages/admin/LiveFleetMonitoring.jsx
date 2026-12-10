import React, { useState, useEffect, useRef } from 'react';
import { tripAPI, busAPI, routeAPI, collegeAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { Navigation, Bus, RefreshCw, Layers, Wifi, WifiOff, Clock } from 'lucide-react';

export default function LiveFleetMonitoring() {
  const { isSuperAdmin, user } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [buses, setBuses] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [activeTrips, setActiveTrips] = useState([]);
  const [selectedBusId, setSelectedBusId] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlightRef = useRef(false);

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchFleet();
    const socket = getSocket();

    const handleFleetLoc = (loc) => {
      setBuses((prev) =>
        prev.map((b) => {
          if (String(b._id) === String(loc.busId)) {
            return {
              ...b,
              status: 'on_trip',
              deviceStatus: 'online',
              currentLocation: {
                latitude: loc.latitude,
                longitude: loc.longitude,
                speed: loc.speed,
                heading: loc.heading,
                updatedAt: loc.timestamp || new Date(),
              },
            };
          }
          return b;
        })
      );
    };

    socket.on('fleet_location_update', handleFleetLoc);
    socket.on('fleet_update', fetchFleet);
    socket.on('trip_started', fetchFleet);
    socket.on('trip_completed', fetchFleet);

    const poll = setInterval(fetchFleet, 10000);

    return () => {
      socket.off('fleet_location_update', handleFleetLoc);
      socket.off('fleet_update', fetchFleet);
      socket.off('trip_started', fetchFleet);
      socket.off('trip_completed', fetchFleet);
      clearInterval(poll);
    };
  }, [selectedCollegeId]);

  const fetchFleet = async (isManual = false) => {
    const manualClick = isManual === true;
    if (manualClick && refreshInFlightRef.current) return;
    if (manualClick) {
      refreshInFlightRef.current = true;
      setRefreshing(true);
    }
    try {
      const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const [busRes, routeRes, tripRes] = await Promise.all([
        busAPI.getAll(params),
        routeAPI.getAll(params),
        tripAPI.getActive(params),
      ]);
      if (busRes.data.success) setBuses(busRes.data.buses || []);
      if (routeRes.data.success) setRoutes(routeRes.data.routes || []);
      if (tripRes.data.success) setActiveTrips(tripRes.data.trips || []);
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
      if (manualClick) {
        setRefreshing(false);
        refreshInFlightRef.current = false;
      }
    }
  };

  const selectedBus = selectedBusId !== 'ALL' ? buses.find((b) => b._id === selectedBusId) : null;
  const activeTripForSelected = selectedBus
    ? activeTrips.find((t) => String(t.bus?._id) === String(selectedBus._id))
    : null;

  const onlineBusesCount = buses.filter((b) => b.deviceStatus === 'online').length;

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading live fleet map..." />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <Navigation className="w-5 h-5 text-campus-royal" />
            {isSuperAdmin ? 'Multi-College Live Fleet Monitor' : `${user?.collegeName || 'College'} Live Fleet Monitor`}
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Monitor all {buses.length} buses, GPS connectivity, and real-time road positions on one map.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <div className="w-56">
              <SearchableSelect
                options={colleges}
                value={selectedCollegeId}
                onChange={(val) => {
                  setSelectedCollegeId(val);
                  setSelectedBusId('ALL');
                }}
                allowClear
                clearLabel="All Colleges"
                placeholder="Filter College..."
              />
            </div>
          )}
          <span className="px-3 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-xs font-bold flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5" />
            {onlineBusesCount} GPS Online
          </span>
          <span className="px-3 py-1 bg-slate-100 text-slate-700 border border-slate-200 rounded-full text-xs font-semibold flex items-center gap-1.5">
            <Bus className="w-3.5 h-3.5" />
            {activeTrips.length} Active Trips
          </span>
          <button
            type="button"
            onClick={() => fetchFleet(true)}
            disabled={refreshing}
            className="p-2 rounded-xl border border-campus-border hover:bg-slate-50 transition text-campus-muted disabled:opacity-60"
            title="Refresh Fleet"
            aria-label="Refresh Fleet"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-campus-royal' : ''}`} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft flex flex-col max-h-[340px] lg:h-[600px]">
          <button
            type="button"
            onClick={() => setSelectedBusId('ALL')}
            className={`w-full mb-3 p-3 rounded-xl border text-xs font-bold flex items-center justify-between transition ${
              selectedBusId === 'ALL'
                ? 'bg-campus-navy text-white border-campus-navy'
                : 'bg-slate-50 text-campus-navy border-campus-border hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2">
              <Layers className="w-4 h-4" />
              All {buses.length} Buses & Routes
            </span>
            <span className="text-[10px] opacity-80">Master View</span>
          </button>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {buses.map((b) => {
              const trip = activeTrips.find((t) => String(t.bus?._id) === String(b._id));
              const isSelected = selectedBusId === b._id;
              const isGpsOnline =
                b.deviceStatus === 'online' &&
                typeof b.currentLocation?.latitude === 'number';

              return (
                <div
                  key={b._id}
                  onClick={() => setSelectedBusId(b._id)}
                  className={`p-3 rounded-xl border cursor-pointer transition text-xs ${
                    isSelected
                      ? 'border-campus-royal bg-blue-50/50 shadow-xs'
                      : 'border-campus-border hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: b.assignedRoute?.color || '#2563EB' }}
                      ></span>
                      <span className="font-bold text-campus-navy text-sm">{b.busNumber}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                        isGpsOnline
                          ? 'bg-emerald-100 text-emerald-800'
                          : b.status === 'active'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {isGpsOnline ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
                      {trip ? 'On Trip' : isGpsOnline ? 'Online' : b.status}
                    </span>
                  </div>

                  <p className="text-[11px] text-campus-muted mt-1 truncate">
                    {b.assignedRoute?.name || 'No Route Assigned'}
                  </p>

                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-campus-border/60 text-[10px] text-slate-500">
                    <span>Driver: {b.assignedDriver?.user?.fullName || 'Unassigned'}</span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      {b.currentLocation?.updatedAt
                        ? new Date(b.currentLocation.updatedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'No GPS'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-3 bg-white p-4 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          {selectedBusId === 'ALL' ? (
            <UniversalMap
              routes={routes}
              buses={buses.filter((b) => b.status === 'on_trip' || b.deviceStatus === 'online')}
              contextKey={`ALL:${selectedCollegeId}`}
              height="560px"
            />
          ) : (
            <UniversalMap
              busLocation={selectedBus?.status === 'on_trip' ? selectedBus?.currentLocation : null}
              stops={selectedBus?.assignedRoute?.stops || []}
              roadGeometry={selectedBus?.assignedRoute?.roadGeometry || []}
              routeColor={selectedBus?.assignedRoute?.color || '#2563EB'}
              routingStatus={selectedBus?.assignedRoute?.routingStatus || 'ok'}
              routingError={selectedBus?.assignedRoute?.routingError || ''}
              busNumber={selectedBus?.busNumber || 'BUS'}
              nextStopName={activeTripForSelected?.nextStop?.name}
              contextKey={selectedBusId}
              height="560px"
            />
          )}
        </div>
      </div>
    </div>
  );
}
