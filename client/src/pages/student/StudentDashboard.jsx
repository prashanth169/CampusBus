import React, { useState, useEffect } from 'react';
import { studentAPI, notificationAPI, collegeAPI, busAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { Link, useNavigate } from 'react-router-dom';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import {
  Bus,
  MapPin,
  Clock,
  User,
  Phone,
  Navigation,
  ArrowRight,
  Bell,
  Building2,
  Compass,
} from 'lucide-react';

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [liveLocation, setLiveLocation] = useState(null);
  const [announcements, setAnnouncements] = useState([]);

  // Multi-college bus selector state
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [collegeBuses, setCollegeBuses] = useState([]);
  const [loadingBuses, setLoadingBuses] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState('');

  const navigate = useNavigate();

  useEffect(() => {
    fetchDashboard();
    fetchAnnouncements();
    fetchColleges();

    const socket = getSocket();

    const handleLocationUpdate = (loc) => {
      setLiveLocation((prev) => ({
        ...prev,
        ...loc,
        updatedAt: loc.timestamp || new Date(),
      }));
    };

    const handleTripStatus = () => {
      fetchDashboard();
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
      console.warn('Error loading college buses:', e);
    } finally {
      setLoadingBuses(false);
    }
  };

  const fetchDashboard = async () => {
    try {
      const res = await studentAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        const defaultCollegeId =
          res.data.college?._id || res.data.student?.collegeId?._id || res.data.student?.collegeId || '';
        if (defaultCollegeId) {
          setSelectedCollegeId((prev) => prev || String(defaultCollegeId));
        }
        if (res.data.bus?.currentLocation) {
          setLiveLocation(res.data.bus.currentLocation);
        }
        if (res.data.bus?._id) {
          setSelectedBusId((prev) => prev || res.data.bus._id);
          getSocket().emit('join_bus', res.data.bus._id);
        }
      }
    } catch (e) {
      console.warn('Dashboard fetch error:', e);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnnouncements = async () => {
    try {
      const res = await notificationAPI.getNotifications();
      if (res.data.success) {
        setAnnouncements(res.data.notifications.slice(0, 3));
      }
    } catch (e) {
      console.warn(e);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-campus-royal border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const chosenBus = collegeBuses.find((b) => String(b._id) === String(selectedBusId)) || null;
  const bus = chosenBus || data?.bus;
  const route = chosenBus?.assignedRoute || data?.route;
  const activeTrip = data?.activeTrip && String(data?.bus?._id) === String(bus?._id) ? data.activeTrip : null;
  const assignedStop = data?.assignedStop;
  const driver = bus?.assignedDriver;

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
    if (bus?.status === 'on_trip' || activeTrip?.status === 'in_progress') {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          On Route
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        Scheduled / Idle
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white rounded-2xl p-6 border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-campus-navy">
            Welcome, {data?.student?.user?.fullName || 'Student'}
          </h1>
          <p className="text-xs text-campus-muted mt-1">
            {data?.college?.collegeName || data?.student?.user?.collegeName || 'Campus Bus Mate'} •{' '}
            Roll No: <span className="font-semibold text-campus-dark">{data?.student?.rollNumber}</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {getStatusBadge()}
          <Link
            to={`/student/tracking${selectedCollegeId ? `?collegeId=${selectedCollegeId}${selectedBusId ? `&busId=${selectedBusId}` : ''}` : ''}`}
            className="flex items-center gap-1.5 px-4 py-2 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-semibold rounded-xl transition shadow-sm"
          >
            <Navigation className="w-4 h-4" />
            Live Map Track
          </Link>
        </div>
      </div>

      {/* Multi-College & Bus Selection Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-campus-border shadow-soft space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-campus-navy flex items-center gap-2">
              <Building2 className="w-4 h-4 text-campus-royal" />
              Select College & Bus to Track
            </h2>
            <p className="text-xs text-campus-muted mt-0.5">
              Choose any college from the dropdown and filter available buses to view routes, stops, and live GPS tracking.
            </p>
          </div>
          <Link
            to="/student/tracking"
            className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1 shrink-0"
          >
            Advanced Bus Search <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-campus-dark mb-1">
              1. Select Available College
            </label>
            <SearchableSelect
              options={colleges}
              value={selectedCollegeId}
              onChange={(val) => setSelectedCollegeId(val)}
              placeholder="Search and select college..."
              searchPlaceholder="Search college name or location..."
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-campus-dark mb-1">
              2. Select Bus ({loadingBuses ? 'Loading...' : `${collegeBuses.length} available`})
            </label>
            <SearchableSelect
              options={collegeBuses}
              value={selectedBusId}
              onChange={(val) => setSelectedBusId(val)}
              disabled={!selectedCollegeId || loadingBuses}
              placeholder={
                !selectedCollegeId
                  ? 'Select a college first...'
                  : loadingBuses
                  ? 'Loading college buses...'
                  : collegeBuses.length === 0
                  ? 'No buses available for this college'
                  : 'Search bus number or route...'
              }
              searchPlaceholder="Search bus number, route, or stop..."
              getOptionValue={(b) => b._id}
              getOptionLabel={(b) => `${b.busNumber}${b.assignedRoute?.name ? ` – ${b.assignedRoute.name}` : ''}`}
              getOptionSubLabel={(b) =>
                b.assignedRoute?.startingLocation
                  ? `${b.assignedRoute.startingLocation} (${b.assignedRoute.stops?.length || 0} stops)`
                  : b.registrationNumber || b.status
              }
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              disabled={!selectedBusId}
              onClick={() =>
                navigate(
                  `/student/tracking?collegeId=${selectedCollegeId}&busId=${selectedBusId}`
                )
              }
              className="w-full py-2.5 px-4 rounded-xl bg-campus-navy hover:bg-campus-royal text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Navigation className="w-3.5 h-3.5" />
              Track Bus
            </button>
          </div>
        </div>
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
            {bus?.registrationNumber || 'Select a college & bus above'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Driver In-Charge</span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-campus-teal flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-lg font-bold text-campus-navy truncate">
            {driver?.user?.fullName || 'Assigned Soon'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 flex items-center gap-1">
            <Compass className="w-3 h-3" />
            {bus?.collegeId?.collegeName || data?.college?.collegeName || 'College Fleet'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Route & Stops</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-base font-bold text-campus-navy truncate">
            {route?.startingLocation || assignedStop?.name || 'Route Preview'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {route?.name || 'No route linked'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Next Stop ETA</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">
            {activeTrip ? `${activeTrip.nextStop?.etaMinutes || 5} Mins` : bus?.status === 'on_trip' ? 'Live' : 'N/A'}
          </div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">
            {activeTrip?.nextStop?.name ? `Towards: ${activeTrip.nextStop.name}` : 'Awaiting Next Journey'}
          </p>
        </div>
      </div>

      {/* Main Map Preview & Route Timeline Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-campus-border shadow-soft space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Navigation className="w-4 h-4 text-campus-royal" />
              <h2 className="font-bold text-sm text-campus-navy">
                {bus ? `${bus.busNumber} Route & Live Preview` : 'Route Preview'}
              </h2>
            </div>
            <Link
              to={`/student/tracking${selectedCollegeId ? `?collegeId=${selectedCollegeId}${selectedBusId ? `&busId=${selectedBusId}` : ''}` : ''}`}
              className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1"
            >
              Full Map View <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <UniversalMap
            busLocation={
              bus?.status === 'on_trip' && typeof bus?.currentLocation?.latitude === 'number'
                ? bus.currentLocation
                : activeTrip
                ? liveLocation
                : null
            }
            stops={route?.stops || []}
            roadGeometry={route?.roadGeometry || []}
            routeColor={route?.color || '#2563EB'}
            routingStatus={route?.routingStatus || 'ok'}
            routingError={route?.routingError || ''}
            busNumber={bus?.busNumber || 'BUS'}
            nextStopName={activeTrip?.nextStop?.name}
            highlightStopName={assignedStop?.name}
            height="340px"
          />
        </div>

        {/* Route Stops Card */}
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          <h2 className="font-bold text-sm text-campus-navy mb-3">
            Route Stop Sequence ({route?.stops?.length || 0})
          </h2>
          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[340px] pr-1">
            {route?.stops?.length > 0 ? (
              route.stops.map((s, idx) => {
                const stopObj = s.stop || s;
                const isMyStop = assignedStop && stopObj._id === assignedStop._id;
                const isCurrentNext = stopObj.name === activeTrip?.nextStop?.name;

                return (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl border text-xs transition ${
                      isMyStop
                        ? 'border-campus-royal bg-blue-50/50'
                        : isCurrentNext
                        ? 'border-campus-teal bg-teal-50/40'
                        : 'border-campus-border bg-slate-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-campus-navy">
                        {idx + 1}. {stopObj.name}
                      </span>
                      {isMyStop && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-campus-royal text-white">
                          Your Stop
                        </span>
                      )}
                      {isCurrentNext && !isMyStop && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-campus-teal text-white">
                          Next Stop
                        </span>
                      )}
                    </div>
                    {stopObj.address && (
                      <p className="text-[11px] text-campus-muted mt-1 truncate">{stopObj.address}</p>
                    )}
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-campus-muted py-8 text-center">
                Select a college and bus above to inspect its route stops.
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
