import React, { useState, useEffect } from 'react';
import { analyticsAPI, collegeAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { Link } from 'react-router-dom';
import {
  Users,
  Bus,
  ShieldCheck,
  Navigation,
  CalendarCheck,
  AlertTriangle,
  ArrowRight,
  Radio,
  Send,
} from 'lucide-react';

export default function AdminDashboard() {
  const { isSuperAdmin, user } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [stats, setStats] = useState(null);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sosAlert, setSosAlert] = useState(null);

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchStats();
    const socket = getSocket();

    const handleFleetUpdate = () => fetchStats();
    const handleEmergency = (em) => {
      setSosAlert({
        busNumber: em.busNumber,
        message: em.message,
        reportedAt: em.reportedAt,
      });
    };

    socket.on('fleet_update', handleFleetUpdate);
    socket.on('emergency_alert', handleEmergency);

    return () => {
      socket.off('fleet_update', handleFleetUpdate);
      socket.off('emergency_alert', handleEmergency);
    };
  }, [selectedCollegeId]);

  const fetchStats = async () => {
    try {
      const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const res = await analyticsAPI.getDashboardStats(params);
      if (res.data.success) {
        setStats(res.data.stats);
        setCharts(res.data.charts);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="w-8 h-8 border-4 border-campus-royal border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const kpis = [
    { label: 'Total Students', value: stats?.totalStudents || 0, icon: Users, color: 'text-campus-royal', bg: 'bg-blue-50' },
    { label: 'Approved Drivers', value: stats?.totalDrivers || 0, icon: ShieldCheck, color: 'text-campus-teal', bg: 'bg-teal-50' },
    { label: 'Active Buses', value: `${stats?.activeBuses || 0} / ${stats?.totalBuses || 0}`, icon: Bus, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { label: 'Ongoing Trips', value: stats?.ongoingTrips || 0, icon: Radio, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'Today Attendance', value: `${stats?.attendancePercentage || 0}%`, icon: CalendarCheck, color: 'text-purple-600', bg: 'bg-purple-50' },
    { label: 'Pending Driver Req.', value: stats?.pendingDriverRequests || 0, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50' },
  ];

  const weeklyTrips = charts?.weeklyTrips || [];
  const maxWeekly = Math.max(...weeklyTrips.map((w) => w.trips || 0), 1);

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-campus-navy">
            {isSuperAdmin ? 'Platform Transit Overview' : `${user?.collegeName || 'College'} Fleet Overview`}
          </h1>
          <p className="text-xs text-campus-muted mt-1">
            Real-time telemetry, operations monitoring, and institutional transportation logistics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {isSuperAdmin && (
            <div className="w-full sm:w-60">
              <SearchableSelect
                options={colleges}
                value={selectedCollegeId}
                onChange={setSelectedCollegeId}
                allowClear
                clearLabel="All Colleges"
                placeholder="Filter College..."
              />
            </div>
          )}
          <Link
            to="/admin/fleet"
            className="px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Navigation className="w-4 h-4" />
            Live Fleet Monitor
          </Link>
          <Link
            to="/admin/notifications"
            className="px-4 py-2.5 rounded-xl bg-campus-navy hover:bg-slate-800 text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            Broadcast Alert
          </Link>
        </div>
      </div>

      {stats?.pendingDriverRequests > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 font-medium">
            <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              You have <strong>{stats.pendingDriverRequests}</strong> pending driver registration request(s) awaiting approval.
            </span>
          </div>
          <Link
            to="/admin/drivers"
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0"
          >
            Review Driver Requests
          </Link>
        </div>
      )}

      {sosAlert && (
        <div className="bg-rose-50 border-2 border-rose-500 text-rose-900 p-4 rounded-2xl flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-rose-600 text-white">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-sm">CRITICAL SOS ALERT: BUS {sosAlert.busNumber}</div>
              <div className="text-xs">{sosAlert.message}</div>
            </div>
          </div>
          <button
            onClick={() => setSosAlert(null)}
            className="px-3 py-1 bg-rose-600 text-white text-xs font-bold rounded-lg"
          >
            Acknowledge
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div key={idx} className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-campus-muted">{kpi.label}</span>
                <div className={`w-7 h-7 rounded-lg ${kpi.bg} ${kpi.color} flex items-center justify-center`}>
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="mt-2 text-xl font-bold text-campus-navy">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-campus-navy">Daily Trip Volume (Last 7 Days)</h2>
              <p className="text-[11px] text-campus-muted">Recorded transit journeys from the database</p>
            </div>
            <span className="text-xs font-semibold text-campus-teal bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200">
              Punctuality: {stats?.punctualityRate ?? 100}%
            </span>
          </div>

          <div className="h-52 flex items-end justify-between gap-2 pt-6 pb-2 border-b border-campus-border">
            {weeklyTrips.map((item, idx) => {
              const heightPercent = item.trips > 0 ? Math.round((item.trips / maxWeekly) * 100) : 6;
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                  <div className="text-[10px] font-bold text-campus-muted">
                    {item.trips}
                  </div>
                  <div
                    style={{ height: `${Math.max(6, heightPercent)}%` }}
                    className={`w-full max-w-[36px] transition-all rounded-t-lg shadow-xs ${
                      item.trips > 0 ? 'bg-campus-royal hover:bg-campus-navy' : 'bg-slate-200'
                    }`}
                  ></div>
                  <span className="text-[10px] font-semibold text-slate-500 uppercase">{item.day}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-campus-navy mb-1">Fleet Operational Status</h2>
            <p className="text-[11px] text-campus-muted mb-4">Real-time status breakdown of college vehicles</p>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-campus-border">
                <span className="flex items-center gap-2 text-campus-dark font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Buses On Trip
                </span>
                <span className="font-bold text-campus-navy">{charts?.busStatus?.on_trip || 0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-campus-border">
                <span className="flex items-center gap-2 text-campus-dark font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                  Active / Ready
                </span>
                <span className="font-bold text-campus-navy">{charts?.busStatus?.active || 0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-campus-border">
                <span className="flex items-center gap-2 text-campus-dark font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
                  Inactive
                </span>
                <span className="font-bold text-campus-navy">{charts?.busStatus?.inactive || 0}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-campus-border">
                <span className="flex items-center gap-2 text-campus-dark font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  Maintenance
                </span>
                <span className="font-bold text-campus-navy">{charts?.busStatus?.maintenance || 0}</span>
              </div>
            </div>
          </div>

          <Link
            to="/admin/buses"
            className="mt-4 w-full py-2 bg-slate-50 hover:bg-slate-100 text-campus-royal font-semibold text-xs rounded-xl border border-campus-border transition text-center flex items-center justify-center gap-1.5"
          >
            Manage Fleet Inventory <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/admin/students"
          className="p-5 rounded-2xl bg-white border border-campus-border shadow-soft hover:shadow-card hover:border-campus-royal transition group"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-sm text-campus-navy group-hover:text-campus-royal transition">
              Student Directory
            </h3>
            <Users className="w-4 h-4 text-campus-muted" />
          </div>
          <p className="text-xs text-campus-muted">
            Manage registrations, allocations, and digital bus passes.
          </p>
        </Link>

        <Link
          to="/admin/drivers"
          className="p-5 rounded-2xl bg-white border border-campus-border shadow-soft hover:shadow-card hover:border-campus-royal transition group"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-sm text-campus-navy group-hover:text-campus-royal transition">
              Driver Registry & Approvals
            </h3>
            <ShieldCheck className="w-4 h-4 text-campus-muted" />
          </div>
          <p className="text-xs text-campus-muted">
            Approve driver access requests, audit licenses, and assign vehicles.
          </p>
        </Link>

        <Link
          to="/admin/routes"
          className="p-5 rounded-2xl bg-white border border-campus-border shadow-soft hover:shadow-card hover:border-campus-royal transition group"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-sm text-campus-navy group-hover:text-campus-royal transition">
              Route Builder
            </h3>
            <Navigation className="w-4 h-4 text-campus-muted" />
          </div>
          <p className="text-xs text-campus-muted">
            Configure routes using shared stops and road-snapped navigation.
          </p>
        </Link>

        <Link
          to="/admin/attendance"
          className="p-5 rounded-2xl bg-white border border-campus-border shadow-soft hover:shadow-card hover:border-campus-royal transition group"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-sm text-campus-navy group-hover:text-campus-royal transition">
              Daily Attendance
            </h3>
            <CalendarCheck className="w-4 h-4 text-campus-muted" />
          </div>
          <p className="text-xs text-campus-muted">
            Verify student boarding rates and generate transportation reports.
          </p>
        </Link>
      </div>
    </div>
  );
}
