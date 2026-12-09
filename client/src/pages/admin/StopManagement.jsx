import React, { useState, useEffect } from 'react';
import { stopAPI } from '../../services/api';
import LocationPickerMap from '../../components/LocationPickerMap';
import { MapPin, Plus, Search, Edit2, Trash2, X, CheckCircle2 } from 'lucide-react';

export default function StopManagement() {
  const [stops, setStops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editingStop, setEditingStop] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchStops();
  }, []);

  const fetchStops = async () => {
    try {
      const res = await stopAPI.getAll();
      if (res.data.success) {
        setStops(res.data.stops);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setEditingStop(null);
    setShowModal(true);
  };

  const handleOpenEdit = (s) => {
    setEditingStop(s);
    setShowModal(true);
  };

  const handleSaveLocation = async ({ name, area, latitude, longitude }) => {
    setSaving(true);
    setStatusMessage('');
    try {
      let res;
      if (editingStop) {
        res = await stopAPI.update(editingStop._id, { name, area, latitude, longitude });
      } else {
        res = await stopAPI.create({ name, area, latitude, longitude });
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

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this stop?')) return;
    try {
      await stopAPI.delete(id);
      fetchStops();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting stop.');
    }
  };

  const filtered = stops.filter((s) => {
    const q = search.toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.area?.toLowerCase().includes(q) ||
      s.address?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <MapPin className="w-5 h-5 text-campus-royal" />
            Hyderabad Bus Stops Directory
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Search any place in Hyderabad, drag the map pin to fine-tune, and save. Affected road routes recalculate automatically.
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

      {/* Search Bar & Count */}
      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:max-w-sm">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search stops by name or Hyderabad area..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 sm:py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs font-semibold text-campus-muted">
            Showing {filtered.length} of {stops.length} Stops
          </span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-campus-muted">Loading Hyderabad stops...</div>
        ) : (
          <>
            {/* Mobile-Friendly Cards View */}
            <div className="md:hidden divide-y divide-campus-border">
              {filtered.map((s) => (
                <div key={s._id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-sm text-campus-navy">{s.name}</h3>
                      <span className="inline-block mt-0.5 text-[11px] font-semibold text-campus-teal bg-teal-50 px-2 py-0.5 rounded">
                        {s.area || 'Hyderabad'}
                      </span>
                    </div>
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
                  </div>
                  <p className="text-[11px] text-campus-muted font-mono">
                    {s.latitude?.toFixed(5)}, {s.longitude?.toFixed(5)}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">Stop Name</th>
                    <th className="py-3 px-4">Hyderabad Locality / Area</th>
                    <th className="py-3 px-4">Map Coordinates</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-campus-border">
                  {filtered.map((s) => (
                    <tr key={s._id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4 font-bold text-campus-dark">{s.name}</td>
                      <td className="py-3 px-4 text-campus-teal font-medium">{s.area || 'Hyderabad'}</td>
                      <td className="py-3 px-4 font-mono text-slate-500 text-[11px]">
                        {s.latitude?.toFixed(5)}, {s.longitude?.toFixed(5)}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleOpenEdit(s)}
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
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Interactive Search & Adjust Location Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-elevated border border-campus-border max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-campus-border">
              <div>
                <h2 className="font-bold text-sm sm:text-base text-campus-navy">
                  {editingStop ? `Edit Stop: ${editingStop.name}` : 'Add New Hyderabad Bus Stop'}
                </h2>
                <p className="text-[11px] text-campus-muted">
                  Search a place, drag the pin or tap the map, then click Save Location.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-campus-navy hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <LocationPickerMap
              initialName={editingStop?.name || ''}
              initialArea={editingStop?.area || 'Hyderabad'}
              initialLat={editingStop?.latitude ?? null}
              initialLng={editingStop?.longitude ?? null}
              onSave={handleSaveLocation}
              onCancel={() => setShowModal(false)}
              saving={saving}
            />
          </div>
        </div>
      )}
    </div>
  );
}
