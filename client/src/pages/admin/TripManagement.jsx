import React, { useState, useEffect } from 'react';
import { tripAPI, busAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { History, Play, X } from 'lucide-react';

export default function TripManagement() {
  const { isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [trips, setTrips] = useState([]);
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [showStartModal, setShowStartModal] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState('');
  const [tripType, setTripType] = useState('morning_pickup');

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [statusFilter, selectedCollegeId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const collegeParam = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const [tRes, bRes] = await Promise.all([
        tripAPI.getHistory({ status: statusFilter, limit: 50, ...collegeParam }),
        busAPI.getAll(collegeParam),
      ]);
      if (tRes.data.success) setTrips(tRes.data.trips || []);
      if (bRes.data.success) setBuses(bRes.data.buses || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleStartTrip = async (e) => {
    e.preventDefault();
    try {
      await tripAPI.start({ busId: selectedBusId, tripType });
      setShowStartModal(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error starting trip.');
    }
  };

  const handleCompleteTrip = async (tripId) => {
    if (!window.confirm('Mark this trip as completed?')) return;
    try {
      await tripAPI.complete(tripId);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error completing trip.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <History className="w-5 h-5 text-campus-royal" />
            Trip Management & Operations Log
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Monitor, initialize, and audit all scheduled student transit runs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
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
          <button
            onClick={() => setShowStartModal(true)}
            className="px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Play className="w-4 h-4" />
            Dispatch Trip Run
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-campus-muted">Filter Status:</span>
            {['', 'in_progress', 'completed', 'delayed'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-lg font-semibold capitalize transition ${
                  statusFilter === st ? 'bg-campus-navy text-white' : 'bg-slate-100 text-campus-muted hover:text-campus-dark'
                }`}
              >
                {st === '' ? 'All Trips' : st.replace('_', ' ')}
              </button>
            ))}
          </div>
          <span className="text-xs font-semibold text-campus-muted">{trips.length} Records</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-campus-muted">Loading trips...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">Vehicle & Route</th>
                  <th className="py-3 px-4">Driver</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Start Time</th>
                  <th className="py-3 px-4">End Time</th>
                  <th className="py-3 px-4">Status & Delays</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-campus-border">
                {trips.map((t) => (
                  <tr key={t._id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-campus-navy">{t.bus?.busNumber || '—'}</div>
                      <div className="text-[11px] text-campus-muted">{t.route?.name || '—'}</div>
                    </td>
                    <td className="py-3 px-4 font-medium text-campus-dark">{t.driver?.user?.fullName || 'Driver'}</td>
                    <td className="py-3 px-4 capitalize text-campus-dark">{t.tripType?.replace('_', ' ') || 'scheduled'}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {t.startTime ? new Date(t.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'N/A'}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {t.endTime ? new Date(t.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'In Transit'}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                          t.status === 'in_progress'
                            ? 'bg-emerald-100 text-emerald-800'
                            : t.status === 'delayed'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                      {t.delayMinutes > 0 && (
                        <span className="block text-[10px] text-amber-600 mt-0.5">+{t.delayMinutes}m delay</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {['in_progress', 'delayed'].includes(t.status) && (
                        <button
                          onClick={() => handleCompleteTrip(t._id)}
                          className="px-2.5 py-1 rounded bg-rose-50 text-rose-600 hover:bg-rose-100 font-bold text-[11px] transition"
                        >
                          Conclude Trip
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showStartModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-campus-border">
            <div className="flex items-center justify-between pb-3 border-b border-campus-border">
              <h2 className="font-bold text-sm text-campus-navy">Dispatch Vehicle Trip</h2>
              <button onClick={() => setShowStartModal(false)} className="text-slate-400 hover:text-campus-navy">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleStartTrip} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Select Bus</label>
                <select
                  required
                  value={selectedBusId}
                  onChange={(e) => setSelectedBusId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="">Select Vehicle...</option>
                  {buses.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.busNumber} ({b.registrationNumber}) - Driver: {b.assignedDriver?.user?.fullName || 'None'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Trip Run Type</label>
                <select
                  value={tripType}
                  onChange={(e) => setTripType(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="morning_pickup">Morning Pickup Run</option>
                  <option value="evening_drop">Evening Drop Run</option>
                  <option value="special">Special Transit Run</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-campus-border">
                <button
                  type="button"
                  onClick={() => setShowStartModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm"
                >
                  Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
