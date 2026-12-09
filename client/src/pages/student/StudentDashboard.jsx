import React, { useState, useEffect } from 'react';
import { studentAPI, notificationAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { Link } from 'react-router-dom';
import UniversalMap from '../../components/UniversalMap';
import {
  Bus,
  MapPin,
  Clock,
  User,
  Phone,
  AlertCircle,
  Navigation,
  ArrowRight,
  ShieldCheck,
  CalendarCheck,
  Bell,
} from 'lucide-react';

export default function StudentDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [liveLocation, setLiveLocation] = useState(null);
  const [announcements, setAnnouncements] = useState([]);

  useEffect(() => {
    fetchDashboard();
    fetchAnnouncements();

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

  const fetchDashboard = async () => {
    try {
      const res = await studentAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        if (res.data.bus?.currentLocation) {
          setLiveLocation(res.data.bus.currentLocation);
        }
        if (res.data.bus?._id) {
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

  const bus = data?.bus;
  const route = data?.route;
  const activeTrip = data?.activeTrip;
  const assignedStop = data?.assignedStop;
  const driver = bus?.assignedDriver;

  const getStatusBadge = () => {
    if (!bus) return <span className="text-slate-400">No Bus Assigned</span>;
    if (activeTrip?.status === 'delayed') {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
          Delayed (+{activeTrip.delayMinutes}m)
        </span>
      );
    }
    if (activeTrip?.status === 'in_progress') {
      return (
        <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          On Route
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        Idle / Scheduled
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
            Roll No: <span className="font-semibold text-campus-dark">{data?.student?.rollNumber}</span> | {data?.student?.department}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {getStatusBadge()}
          <Link
            to="/student/tracking"
            className="flex items-center gap-1.5 px-4 py-2 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-semibold rounded-xl transition shadow-sm"
          >
            <Navigation className="w-4 h-4" />
            Live Map Track
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Assigned Bus</span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-campus-royal flex items-center justify-center">
              <Bus className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">{bus?.busNumber || 'Not Assigned'}</div>
          <p className="text-[11px] text-campus-muted mt-1 truncate">{bus?.registrationNumber || 'Pending Allocation'}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Driver In-Charge</span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-campus-teal flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">{driver?.user?.fullName || 'Driver Assigned'}</div>
          <p className="text-[11px] text-campus-muted mt-1 flex items-center gap-1">
            <Phone className="w-3 h-3" />
            {driver?.user?.mobileNumber || 'Contact in Portal'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Your Pick-up Stop</span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-base font-bold text-campus-navy truncate">{assignedStop?.name || 'Main Gate'}</div>
          <p className="text-[11px] text-campus-muted mt-1">{route?.name || 'Express Corridor'}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-campus-muted">Next Stop ETA</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 text-xl font-bold text-campus-navy">
            {activeTrip ? `${activeTrip.nextStop?.etaMinutes || 5} Mins` : 'N/A'}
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
              <h2 className="font-bold text-sm text-campus-navy">Live Bus Location Preview</h2>
            </div>
            <Link to="/student/tracking" className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1">
              Full Map View <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <UniversalMap
            busLocation={activeTrip ? liveLocation : null}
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
          <h2 className="font-bold text-sm text-campus-navy mb-3">Route Stop Sequence</h2>
          <div className="flex-1 overflow-y-auto space-y-3 max-h-[340px] pr-1">
            {route?.stops?.length > 0 ? (
              route.stops.map((s, idx) => {
                const stopObj = s.stop || s;
                const isMyStop = stopObj._id === assignedStop?._id;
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
              <p className="text-xs text-campus-muted py-8 text-center">No stop details configured yet.</p>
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
