import React, { useState, useEffect } from 'react';
import { driverAPI, tripAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bus,
  Radio,
  Play,
  Square,
  AlertTriangle,
  Clock,
  Compass,
  Users,
  CheckCircle2,
  Phone,
  ShieldAlert,
  ArrowRight,
} from 'lucide-react';

export default function DriverDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    fetchDriverDashboard();
    const socket = getSocket();

    const refresh = () => fetchDriverDashboard();
    socket.on('trip_started', refresh);
    socket.on('trip_completed', refresh);

    return () => {
      socket.off('trip_started', refresh);
      socket.off('trip_completed', refresh);
    };
  }, []);

  const fetchDriverDashboard = async () => {
    try {
      const res = await driverAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  const handleStartTrip = async (tripType = 'morning_pickup') => {
    if (!data?.bus?._id) {
      alert('No bus assigned to your account.');
      return;
    }
    setActionLoading(true);
    try {
      const res = await tripAPI.start({
        busId: data.bus._id,
        tripType,
      });
      if (res.data.success) {
        fetchDriverDashboard();
        navigate('/driver/tracking');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error starting trip.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCompleteTrip = async () => {
    if (!data?.activeTrip?._id) return;
    if (!window.confirm('Are you sure you want to conclude and complete this trip?')) return;

    setActionLoading(true);
    try {
      await tripAPI.complete(data.activeTrip._id);
      fetchDriverDashboard();
    } catch (err) {
      alert(err.response?.data?.message || 'Error completing trip.');
    } finally {
      setActionLoading(false);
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
  const students = data?.students || [];
  const recentTrips = data?.recentTrips || [];

  return (
    <div className="space-y-6">
      {/* Driver Header */}
      <div className="bg-white rounded-2xl p-6 border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-campus-navy">
            Welcome, {data?.driver?.user?.fullName || 'Driver'}
          </h1>
          <p className="text-xs text-campus-muted mt-1">
            License: <span className="font-mono text-campus-dark font-semibold">{data?.driver?.licenseNumber}</span> • Bus: <span className="font-bold text-campus-royal">{bus?.busNumber || 'None'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTrip ? (
            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Trip In Progress
              </span>
              <Link
                to="/driver/tracking"
                className="px-4 py-2 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-semibold rounded-xl transition shadow-sm flex items-center gap-1.5"
              >
                <Radio className="w-4 h-4" />
                Live GPS Controls
              </Link>
            </div>
          ) : (
            <button
              onClick={() => handleStartTrip('morning_pickup')}
              disabled={actionLoading || !bus}
              className="px-5 py-2.5 bg-campus-navy hover:bg-campus-royal text-white text-xs font-bold rounded-xl transition shadow-sm flex items-center gap-2 disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {actionLoading ? 'Initializing...' : 'Start Morning Trip'}
            </button>
          )}
        </div>
      </div>

      {/* Quick KPI stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Assigned Bus</span>
          <div className="mt-2 text-xl font-bold text-campus-navy">{bus?.busNumber || 'None'}</div>
          <p className="text-[11px] text-campus-muted mt-1">{bus?.registrationNumber || 'Standard Bus'}</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Assigned Route</span>
          <div className="mt-2 text-base font-bold text-campus-navy truncate">{route?.name || 'Assigned Route'}</div>
          <p className="text-[11px] text-campus-muted mt-1">{route?.stops?.length || 0} Scheduled Stops</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Registered Passengers</span>
          <div className="mt-2 text-xl font-bold text-campus-teal">{students.length} Students</div>
          <p className="text-[11px] text-campus-muted mt-1">Allocated to this vehicle</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Driver Safety Rating</span>
          <div className="mt-2 text-xl font-bold text-amber-600">{data?.driver?.rating || 4.9} ★</div>
          <p className="text-[11px] text-campus-muted mt-1">{data?.driver?.experienceYears || 5} Years Exp.</p>
        </div>
      </div>

      {/* Active Trip Telemetry Card (if on trip) */}
      {activeTrip && (
        <div className="bg-gradient-to-r from-campus-navy to-[#183963] text-white p-6 rounded-2xl shadow-card flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Live Broadcast Active
            </div>
            <h2 className="text-lg font-bold text-white mt-1">Trip Active: {route?.name}</h2>
            <p className="text-xs text-slate-300">
              Started at: {new Date(activeTrip.startTime).toLocaleTimeString()} • Next: {activeTrip.nextStop?.name || 'Next Stop'} (~{activeTrip.nextStop?.etaMinutes || 5} mins)
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/driver/tracking"
              className="px-4 py-2 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold rounded-xl transition"
            >
              Open Live Console
            </Link>
            <button
              onClick={handleCompleteTrip}
              disabled={actionLoading}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5"
            >
              <Square className="w-4 h-4" />
              End Journey
            </button>
          </div>
        </div>
      )}

      {/* Student Passenger Manifest */}
      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-campus-navy">Student Passenger Manifest</h2>
            <p className="text-[11px] text-campus-muted">Students assigned to Bus {bus?.busNumber}</p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-campus-dark rounded-lg">
            {students.length} Allocated
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
              <tr>
                <th className="py-3 px-4">Student Name</th>
                <th className="py-3 px-4">Roll Number</th>
                <th className="py-3 px-4">Designated Stop</th>
                <th className="py-3 px-4">Contact Phone</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-campus-border">
              {students.length > 0 ? (
                students.map((st) => (
                  <tr key={st._id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-bold text-campus-dark">{st.user?.fullName}</td>
                    <td className="py-3 px-4 font-mono text-campus-muted">{st.rollNumber}</td>
                    <td className="py-3 px-4 font-medium text-campus-teal">{st.assignedStop?.name || 'Main Campus'}</td>
                    <td className="py-3 px-4 text-slate-500">{st.user?.mobileNumber || st.guardianPhone || 'N/A'}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="4" className="py-8 text-center text-campus-muted">
                    No students currently assigned to this bus.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
