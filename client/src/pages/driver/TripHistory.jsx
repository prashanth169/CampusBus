import React, { useState, useEffect } from 'react';
import { tripAPI } from '../../services/api';
import LoadingSpinner from '../../components/LoadingSpinner';
import { History, CheckCircle2, Clock, AlertTriangle, Calendar } from 'lucide-react';

export default function TripHistory() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchTrips();
  }, []);

  const fetchTrips = async () => {
    setError('');
    try {
      const res = await tripAPI.getHistory({ limit: 30 });
      if (res.data.success) {
        setTrips(res.data.trips || []);
      }
    } catch (e) {
      console.error(e);
      setError(e.response?.data?.message || 'Unable to load trip logs.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading trip logs..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <History className="w-5 h-5 text-campus-royal" />
          Driver Trip Logs & Completed Journeys
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Historical record of your trips, completion times, and logged delays.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2">
          <span>{error}</span>
          <button onClick={fetchTrips} className="font-bold underline">
            Retry
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border">
          <h2 className="text-sm font-bold text-campus-navy">Completed Trips</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Route</th>
                <th className="py-3 px-4">Bus</th>
                <th className="py-3 px-4">Start Time</th>
                <th className="py-3 px-4">End Time</th>
                <th className="py-3 px-4">Delay Log</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-campus-border">
              {trips.length > 0 ? (
                trips.map((t) => (
                  <tr key={t._id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-semibold text-campus-dark">
                      {new Date(t.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 font-bold text-campus-dark">{t.route?.name || 'Route'}</td>
                    <td className="py-3 px-4 text-campus-muted">{t.bus?.busNumber || 'BUS'}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {t.startTime ? new Date(t.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'N/A'}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                      {t.endTime ? new Date(t.endTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'In Progress'}
                    </td>
                    <td className="py-3 px-4">
                      {t.delayMinutes > 0 ? (
                        <span className="text-amber-700 bg-amber-50 px-2 py-0.5 rounded font-semibold text-[11px]">
                          +{t.delayMinutes}m ({t.delayReason})
                        </span>
                      ) : (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-semibold text-[11px]">
                          On-Time
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-campus-dark capitalize">
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="py-8 text-center text-campus-muted">
                    No past trip records found.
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
