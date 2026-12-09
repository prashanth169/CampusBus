import React, { useState, useEffect } from 'react';
import { attendanceAPI } from '../../services/api';
import LoadingSpinner from '../../components/LoadingSpinner';
import { CalendarCheck, CheckCircle2, XCircle, Clock, AlertCircle } from 'lucide-react';

export default function MyAttendance() {
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({ totalDays: 0, presentCount: 0, rate: 100 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAttendance();
  }, []);

  const fetchAttendance = async () => {
    try {
      const res = await attendanceAPI.getMy();
      if (res.data.success) {
        setRecords(res.data.records);
        setStats(res.data.stats);
      }
    } catch (err) {
      console.warn(err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text="Loading attendance records..." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <CalendarCheck className="w-5 h-5 text-campus-royal" />
          My Transit Attendance Records
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Boarding verifications recorded by your assigned bus driver & transit staff.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Attendance Rate</span>
          <div className="mt-2 text-2xl font-bold text-campus-teal">{stats.rate}%</div>
          <p className="text-[11px] text-campus-muted mt-1">Overall college bus boarding rate</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Days Present</span>
          <div className="mt-2 text-2xl font-bold text-campus-navy">{stats.presentCount} Days</div>
          <p className="text-[11px] text-campus-muted mt-1">Verified on-board trips</p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <span className="text-xs font-semibold text-campus-muted">Total Recorded Journeys</span>
          <div className="mt-2 text-2xl font-bold text-campus-navy">{stats.totalDays}</div>
          <p className="text-[11px] text-campus-muted mt-1">Current academic semester</p>
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border">
          <h2 className="text-sm font-bold text-campus-navy">Boarding Log History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Bus</th>
                <th className="py-3 px-4">Boarding Stop</th>
                <th className="py-3 px-4">Time Logged</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-campus-border">
              {records.length > 0 ? (
                records.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-semibold text-campus-dark">{r.date}</td>
                    <td className="py-3 px-4 text-campus-dark">{r.bus?.busNumber || 'Assigned Bus'}</td>
                    <td className="py-3 px-4 text-campus-muted">{r.stop?.name || 'Scheduled Stop'}</td>
                    <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                      {new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 px-4">
                      {r.status === 'present' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Present
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          <XCircle className="w-3 h-3" />
                          Absent
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 capitalize text-campus-muted">{r.markedBy} Verified</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-campus-muted">
                    No boarding logs recorded yet.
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
