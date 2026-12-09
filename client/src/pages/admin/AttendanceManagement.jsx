import React, { useState, useEffect } from 'react';
import { attendanceAPI, busAPI, studentAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { CalendarCheck, Plus, CheckCircle2, XCircle, Download, X } from 'lucide-react';

export default function AttendanceManagement() {
  const { isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [records, setRecords] = useState([]);
  const [buses, setBuses] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [selectedBus, setSelectedBus] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [markStudentId, setMarkStudentId] = useState('');
  const [markBusId, setMarkBusId] = useState('');
  const [markStatus, setMarkStatus] = useState('present');

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadAttendance();
  }, [selectedDate, selectedBus, selectedCollegeId]);

  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
        const [bRes, stRes] = await Promise.all([busAPI.getAll(params), studentAPI.getAll(params)]);
        if (bRes.data.success) setBuses(bRes.data.buses || []);
        if (stRes.data.success) setStudents(stRes.data.students || []);
      } catch (e) {
        console.error(e);
      }
    };
    fetchMetadata();
  }, [selectedCollegeId, isSuperAdmin]);

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const collegeParam = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const res = await attendanceAPI.getDaily({ date: selectedDate, busId: selectedBus, ...collegeParam });
      if (res.data.success) {
        setRecords(res.data.records || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleManualMark = async (e) => {
    e.preventDefault();
    try {
      await attendanceAPI.record({
        studentId: markStudentId,
        busId: markBusId,
        status: markStatus,
        type: 'boarding',
      });
      setShowModal(false);
      loadAttendance();
    } catch (err) {
      alert(err.response?.data?.message || 'Error recording attendance.');
    }
  };

  const exportCSV = () => {
    const headers = ['Date,Student Name,Roll Number,Bus Number,Stop,Time,Status,Marked By\n'];
    const rows = records.map(
      (r) =>
        `"${r.date}","${r.student?.user?.fullName || ''}","${r.student?.rollNumber || ''}","${r.bus?.busNumber || ''}","${r.stop?.name || ''}","${new Date(r.time).toLocaleTimeString()}","${r.status}","${r.markedBy}"`
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance_${selectedDate}.csv`;
    a.click();
  };

  const presentCount = records.filter((r) => r.status === 'present').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-campus-royal" />
            Transit Attendance & Boarding Manifests
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Audit student boarding timestamps, generate compliance reports, and record manual check-ins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {isSuperAdmin && (
            <div className="w-full sm:w-56">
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
          <button
            onClick={exportCSV}
            className="px-3.5 py-2.5 rounded-xl border border-campus-border hover:bg-slate-50 transition text-xs font-semibold text-campus-dark flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-campus-muted" />
            Export Log
          </button>
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Log Boarding
          </button>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-campus-border shadow-soft flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-campus-muted">Select Date:</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-campus-border text-xs bg-slate-50 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-campus-muted">Bus Vehicle:</span>
            <select
              value={selectedBus}
              onChange={(e) => setSelectedBus(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-campus-border text-xs bg-slate-50 focus:bg-white"
            >
              <option value="">All Vehicles</option>
              {buses.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.busNumber}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="text-campus-muted">
            Total Boardings: <strong className="text-campus-navy">{records.length}</strong>
          </span>
          <span className="text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 font-bold">
            Present: {presentCount}
          </span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-campus-muted">Loading attendance records...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Roll Number</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Boarding Stop</th>
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-campus-border">
                {records.length > 0 ? (
                  records.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-bold text-campus-dark">{r.student?.user?.fullName}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-campus-royal">{r.student?.rollNumber}</td>
                      <td className="py-3 px-4 font-bold text-campus-navy">{r.bus?.busNumber}</td>
                      <td className="py-3 px-4 text-campus-teal font-medium">{r.stop?.name || 'On Corridor'}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {new Date(r.time).toLocaleTimeString()}
                      </td>
                      <td className="py-3 px-4 capitalize text-campus-muted">{r.markedBy} Verified</td>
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
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="py-8 text-center text-campus-muted">
                      No boarding records found for the selected date and filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-campus-border">
            <div className="flex items-center justify-between pb-3 border-b border-campus-border">
              <h2 className="font-bold text-sm text-campus-navy">Manual Attendance Check-In</h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-campus-navy">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleManualMark} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Select Student</label>
                <select
                  required
                  value={markStudentId}
                  onChange={(e) => setMarkStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="">Select Student...</option>
                  {students.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.user?.fullName} ({s.rollNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Select Bus</label>
                <select
                  required
                  value={markBusId}
                  onChange={(e) => setMarkBusId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="">Select Bus...</option>
                  {buses.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.busNumber}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Boarding Status</label>
                <select
                  value={markStatus}
                  onChange={(e) => setMarkStatus(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="present">Present (Boarded)</option>
                  <option value="absent">Absent</option>
                  <option value="late">Late Boarding</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-campus-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm"
                >
                  Confirm Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
