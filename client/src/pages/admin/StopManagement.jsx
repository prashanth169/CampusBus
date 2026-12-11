import React, { useState, useEffect } from 'react';
import { stopAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import LocationPickerMap from '../../components/LocationPickerMap';
import { smartFuzzyFilter } from '../../utils/fuzzySearch';
import { MapPin, Plus, Search, Edit2, Trash2, X, CheckCircle2, Share2, AlertCircle, Navigation } from 'lucide-react';

export default function StopManagement() {
  const { user, isSuperAdmin } = useAuth();
  const [stops, setStops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState('all'); // 'all' | 'mine'
  const [statusMessage, setStatusMessage] = useState('');

  // Modal & Road-Snap Proposal Review
  const [showModal, setShowModal] = useState(false);
  const [editingStop, setEditingStop] = useState(null);
  const [saving, setSaving] = useState(false);
  const [roadReviewStop, setRoadReviewStop] = useState(null);
  const [proposingId, setProposingId] = useState(null);

  useEffect(() => {
    fetchStops();
  }, []);

  const fetchStops = async () => {
    try {
      const res = await stopAPI.getAll();
      if (res.data.success) {
        setStops(res.data.stops || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const canModifyStop = (s) => {
    if (isSuperAdmin) return true;
    if (!s.createdByCollege) return true;
    const ownerId = s.createdByCollege?._id || s.createdByCollege;
    return String(ownerId) === String(user?.collegeId);
  };

  const handleOpenAdd = () => {
    setEditingStop(null);
    setShowModal(true);
  };

  const handleOpenEdit = (s) => {
    setEditingStop(s);
    setShowModal(true);
  };

  const handleSaveLocation = async ({ name, area, address, latitude, longitude }) => {
    setSaving(true);
    setStatusMessage('');
    try {
      let res;
      if (roadReviewStop) {
        res = await stopAPI.approveRoadFix(roadReviewStop._id, {
          latitude,
          longitude,
          roadName: roadReviewStop.proposedCorrection?.roadName || area,
        });
        setRoadReviewStop(null);
      } else if (editingStop) {
        res = await stopAPI.update(editingStop._id, { name, area, address, latitude, longitude });
      } else {
        res = await stopAPI.create({ name, area, address, latitude, longitude });
      }
      setShowModal(false);
      if (res.data?.message) {
        setStatusMessage(res.data.message);
      }
      await fetchStops();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving stop location.');
    } finally {
      setSaving(false);
    }
  };

  const handleProposeRoadFix = async (stopItem) => {
    setProposingId(stopItem._id);
    setStatusMessage('');
    try {
      const res = await stopAPI.proposeRoadFix(stopItem._id);
      if (res.data?.success && res.data?.proposed) {
        setEditingStop(null);
        setRoadReviewStop({
          ...stopItem,
          proposedCorrection: res.data.proposed,
        });
        setShowModal(true);
      } else {
        setStatusMessage(res.data?.message || 'Google Roads road-snapping unavailable.');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to propose road-snapped location.');
    } finally {
      setProposingId(null);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this stop?')) return;
    try {
      await stopAPI.delete(id);
      fetchStops();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting stop.');
    }
  };

  const filtered = smartFuzzyFilter(
    stops.filter((s) => {
      if (scopeFilter === 'mine' && user?.collegeId) {
        const ownerId = s.createdByCollege?._id || s.createdByCollege;
        return String(ownerId) === String(user.collegeId);
      }
      return true;
    }),
    search,
    [
      { name: 'name', weight: 2.2 },
      { name: 'area', weight: 1.5 },
      { name: 'address', weight: 1.1 },
      { name: 'createdByCollege.collegeName', weight: 1 },
    ]
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <MapPin className="w-5 h-5 text-campus-royal" />
            Shared Predefined Bus Stops Directory
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Search locations on the map, drag the pin to adjust coordinates, and save. Predefined stops are reusable across all colleges without duplicating records.
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Bus Stop
        </button>
      </div>

      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{statusMessage}</span>
          </div>
          <button onClick={() => setStatusMessage('')} className="text-emerald-700 font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search stops, areas, or college..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
              />
            </div>

            {user?.collegeId && (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setScopeFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    scopeFilter === 'all' ? 'bg-campus-navy text-white' : 'bg-slate-100 text-campus-muted'
                  }`}
                >
                  All Shared Stops
                </button>
                <button
                  type="button"
                  onClick={() => setScopeFilter('mine')}
                  className={`px-3 py-1.5 rounded-lg font-semibold ${
                    scopeFilter === 'mine' ? 'bg-campus-navy text-white' : 'bg-slate-100 text-campus-muted'
                  }`}
                >
                  My College Stops
                </button>
              </div>
            )}
          </div>

          <span className="text-xs font-semibold text-campus-muted">
            Showing {filtered.length} of {stops.length} Stops
          </span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-campus-muted">Loading bus stops...</div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-campus-border">
              {filtered.map((s) => {
                const editable = canModifyStop(s);
                return (
                  <div key={s._id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-sm text-campus-navy">{s.name}</h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-[11px] font-semibold text-campus-teal bg-teal-50 px-2 py-0.5 rounded">
                            {s.area || 'Hyderabad'}
                          </span>
                          {s.createdByCollege?.collegeName && (
                            <span className="text-[10px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                              {s.createdByCollege.collegeName}
                            </span>
                          )}
                        </div>
                      </div>
                      {editable && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleOpenEdit(s)}
                            className="p-2 rounded-lg border border-campus-border bg-slate-50 text-campus-navy"
                            aria-label="Edit Stop"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(s._id)}
                            className="p-2 rounded-lg border border-campus-border bg-rose-50 text-rose-600"
                            aria-label="Delete Stop"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-campus-muted font-mono">
                      {s.latitude?.toFixed(5)}, {s.longitude?.toFixed(5)}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">Stop Name</th>
                    <th className="py-3 px-4">Locality / Area</th>
                    <th className="py-3 px-4">Created By</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Coordinates</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-campus-border">
                  {filtered.map((s) => {
                    const editable = canModifyStop(s);
                    return (
                      <tr key={s._id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4">
                          <div className="font-bold text-campus-dark">{s.name}</div>
                          {s.address && <div className="text-[11px] text-campus-muted truncate max-w-[240px]">{s.address}</div>}
                        </td>
                        <td className="py-3 px-4 text-campus-teal font-medium">{s.area || 'Hyderabad'}</td>
                        <td className="py-3 px-4">
                          {s.createdByCollege?.collegeName ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                              <Share2 className="w-3 h-3 text-campus-royal" />
                              {s.createdByCollege.collegeName}
                            </span>
                          ) : (
                            <span className="text-slate-400">Shared</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {s.verificationStatus === 'verified' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Verified Stop
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                              <AlertCircle className="w-3 h-3" />
                              Manual Check
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                          {s.latitude?.toFixed(5)}, {s.longitude?.toFixed(5)}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {editable ? (
                            <>
                              <button
                                onClick={() => handleProposeRoadFix(s)}
                                disabled={proposingId === s._id}
                                className="px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-campus-royal font-semibold inline-flex items-center gap-1 transition disabled:opacity-50"
                                title="Snap stop coordinate to actual main road via Google Roads API"
                              >
                                <Navigation className="w-3.5 h-3.5" />
                                {proposingId === s._id ? 'Checking...' : 'Snap to Road'}
                              </button>
                              <button
                                onClick={() => {
                                  setRoadReviewStop(null);
                                  handleOpenEdit(s);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-campus-border hover:bg-slate-100 text-campus-navy font-semibold inline-flex items-center gap-1 transition"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                Adjust on Map
                              </button>
                              <button
                                onClick={() => handleDelete(s._id)}
                                className="p-1.5 rounded-lg border border-campus-border hover:bg-rose-50 text-campus-muted hover:text-rose-600 transition"
                                title="Delete"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-campus-muted italic">
                              Reusable Shared Stop
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-elevated border border-campus-border max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-campus-border">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-campus-navy">
                  {roadReviewStop
                    ? `Approve Road-Aligned Position: ${roadReviewStop.name}`
                    : editingStop
                    ? `Edit Stop: ${editingStop.name}`
                    : 'Add New Shared Bus Stop'}
                </h2>
                <p className="text-[11px] text-campus-muted">
                  {roadReviewStop
                    ? 'Compare original coordinates against the Google Roads proposal, adjust if needed, then save to update routes.'
                    : 'Search a location, drag the pin or tap the map, then click Save Stop Location.'}
                </p>
              </div>
              <button
                onClick={() => {
                  setRoadReviewStop(null);
                  setShowModal(false);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-campus-navy hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {roadReviewStop?.proposedCorrection && (
              <div className="mb-4 p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs space-y-1">
                <div className="font-bold text-campus-navy">
                  Google Roads Proposal ({roadReviewStop.proposedCorrection.distanceFromOriginalM} m from original)
                </div>
                <div className="text-campus-muted font-mono text-[11px]">
                  Original: {roadReviewStop.latitude?.toFixed(6)}, {roadReviewStop.longitude?.toFixed(6)} → Proposed:{' '}
                  {roadReviewStop.proposedCorrection.latitude?.toFixed(6)},{' '}
                  {roadReviewStop.proposedCorrection.longitude?.toFixed(6)}
                </div>
                {roadReviewStop.proposedCorrection.roadName && (
                  <div className="text-campus-teal font-semibold">
                    Detected Road: {roadReviewStop.proposedCorrection.roadName}
                  </div>
                )}
              </div>
            )}

            <LocationPickerMap
              initialName={(roadReviewStop || editingStop)?.name || ''}
              initialArea={(roadReviewStop || editingStop)?.area || 'Hyderabad'}
              initialAddress={
                roadReviewStop?.proposedCorrection?.roadName || (roadReviewStop || editingStop)?.address || ''
              }
              initialLat={
                roadReviewStop?.proposedCorrection?.latitude ?? editingStop?.latitude ?? null
              }
              initialLng={
                roadReviewStop?.proposedCorrection?.longitude ?? editingStop?.longitude ?? null
              }
              existingStops={stops}
              onSave={handleSaveLocation}
              onCancel={() => {
                setRoadReviewStop(null);
                setShowModal(false);
              }}
              saving={saving}
            />
          </div>
        </div>
      )}
    </div>
  );
}
