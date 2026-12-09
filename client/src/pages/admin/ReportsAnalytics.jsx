import React, { useState, useEffect } from 'react';
import { analyticsAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { BarChart3, Bus, Users, Clock } from 'lucide-react';

export default function ReportsAnalytics() {
  const { isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    fetchStats();
  }, [selectedCollegeId]);

  const fetchStats = async () => {
    setLoading(true);
    try {
      const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const res = await analyticsAPI.getDashboardStats(params);
      if (res.data.success) {
        setData(res.data);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-campus-royal border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-campus-royal" />
            Transportation Analytics & Performance Reports
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Live database metrics on route utilization, fleet punctuality, and student passenger volumes.
          </p>
        </div>
        {isSuperAdmin && (
          <div className="w-full sm:w-64">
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
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-campus-muted">Vehicle Seat Utilization</span>
            <Bus className="w-4 h-4 text-campus-royal" />
          </div>
          <div className="text-2xl font-bold text-campus-navy">{stats?.capacityUtilization ?? 0}%</div>
          <p className="text-[11px] text-campus-muted mt-1">
            {stats?.totalStudents || 0} students across {stats?.totalCapacity || 0} total fleet seats
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-campus-muted">On-Time Punctuality</span>
            <Clock className="w-4 h-4 text-campus-teal" />
          </div>
          <div className="text-2xl font-bold text-campus-teal">{stats?.punctualityRate ?? 100}%</div>
          <p className="text-[11px] text-campus-muted mt-1">
            {stats?.delayedBuses || 0} currently delayed active vehicle(s)
          </p>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-campus-muted">Today's Boarding Attendance</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-campus-navy">{stats?.attendancePercentage ?? 0}%</div>
          <p className="text-[11px] text-campus-muted mt-1">
            {stats?.presentToday || 0} present check-in(s) recorded today
          </p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft space-y-4">
        <h2 className="text-sm font-bold text-campus-navy">Fleet Summary Diagnostics</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-campus-border">
            <h3 className="font-bold text-campus-dark mb-1">Active Network Coverage</h3>
            <p className="text-campus-muted leading-relaxed">
              Currently operating <strong>{stats?.totalRoutes || 0}</strong> active route(s) with{' '}
              <strong>{stats?.activeBuses || 0}</strong> active vehicle(s) out of{' '}
              <strong>{stats?.totalBuses || 0}</strong> registered fleet vehicles.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-campus-border">
            <h3 className="font-bold text-campus-dark mb-1">Driver & Operations Readiness</h3>
            <p className="text-campus-muted leading-relaxed">
              <strong>{stats?.totalDrivers || 0}</strong> approved driver(s) active and{' '}
              <strong>{stats?.completedTripsToday || 0}</strong> trip(s) completed today.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
