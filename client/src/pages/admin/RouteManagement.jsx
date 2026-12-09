import React, { useState, useEffect } from 'react';
import { routeAPI, stopAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LocationPickerMap from '../../components/LocationPickerMap';
import {
  Compass,
  Plus,
  Edit2,
  Trash2,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Clock,
  X,
  Layers,
  Search,
  MapPin,
} from 'lucide-react';

const ROUTE_COLOR_PALETTE = [
  '#2563EB', '#0D9488', '#7C3AED', '#DC2626', '#EA580C',
  '#D97706', '#059669', '#DB2777', '#4F46E5', '#0891B2', '#142D4E',
];

export default function RouteManagement() {
  const { user, isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [routes, setRoutes] = useState([]);
  const [allStops, setAllStops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [showAllOnMap, setShowAllOnMap] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [recalcLoading, setRecalcLoading] = useState(false);

  // Route Modal
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [stopSearch, setStopSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    collegeId: '',
    busNumber: '',
    code: '',
    name: '',
    academicYear: '2026–27',
    startingLocation: '',
    destination: '',
    morningPickupTime: '8:00 AM',
    eveningDepartureTime: '4:35 PM',
    color: '#2563EB',
    selectedStopIds: [],
  });

  // Inline Create New Stop on Map Modal
  const [showNewStopModal, setShowNewStopModal] = useState(false);
  const [savingStop, setSavingStop] = useState(false);

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      });
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [selectedCollegeId]);

  const loadData = async () => {
    setLoading(true);
    try {
      const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const [rRes, sRes] = await Promise.all([routeAPI.getAll(params), stopAPI.getAll()]);
      if (rRes.data.success) {
        setRoutes(rRes.data.routes || []);
        if (rRes.data.routes.length > 0) {
          setSelectedRoute((prev) => {
            if (prev) {
              return rRes.data.routes.find((rt) => rt._id === prev._id) || rRes.data.routes[0];
            }
            return rRes.data.routes[0];
          });
        } else {
          setSelectedRoute(null);
        }
      }
      if (sRes.data.success) setAllStops(sRes.data.stops || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setEditId(null);
    const defaultColId = selectedCollegeId || user?.collegeId || '';
    const defaultCol = colleges.find((c) => String(c._id) === String(defaultColId));
    setFormData({
      collegeId: defaultColId,
      busNumber: '',
      code: '',
      name: '',
      academicYear: '2026–27',
      startingLocation: '',
      destination: defaultCol?.collegeName || user?.collegeName || '',
      morningPickupTime: '8:00 AM',
      eveningDepartureTime: '4:35 PM',
      color: ROUTE_COLOR_PALETTE[routes.length % ROUTE_COLOR_PALETTE.length],
      selectedStopIds: [],
    });
    setStopSearch('');
    setShowModal(true);
  };

  const handleOpenEdit = (r) => {
    setEditId(r._id);
    const orderedIds = (r.stops || [])
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => s.stop?._id || s.stop)
      .filter(Boolean);

    setFormData({
      collegeId: r.collegeId?._id || r.collegeId || '',
      busNumber: r.busNumber || r.code || '',
      code: r.code || '',
      name: r.name || '',
      academicYear: r.academicYear || '2026–27',
      startingLocation: r.startingLocation || r.startPoint?.name || '',
      destination: r.destination || r.collegeId?.collegeName || '',
      morningPickupTime: r.morningPickupTime || '8:00 AM',
      eveningDepartureTime: r.eveningDepartureTime || '4:35 PM',
      color: r.color || '#2563EB',
      selectedStopIds: orderedIds,
    });
    setStopSearch('');
    setShowModal(true);
  };

  const handleMoveStop = (idx, dir) => {
    const arr = [...formData.selectedStopIds];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= arr.length) return;
    [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
    setFormData({ ...formData, selectedStopIds: arr });
  };

  const handleAddStopToSequence = (stopId) => {
    if (!formData.selectedStopIds.includes(stopId)) {
      setFormData({ ...formData, selectedStopIds: [...formData.selectedStopIds, stopId] });
    }
  };

  const handleRemoveStopFromSequence = (stopId) => {
    setFormData({
      ...formData,
      selectedStopIds: formData.selectedStopIds.filter((id) => id !== stopId),
    });
  };

  const handleCreateInlineStop = async ({ name, area, address, latitude, longitude }) => {
    setSavingStop(true);
    try {
      const res = await stopAPI.create({
        name,
        area,
        address,
        latitude,
        longitude,
        collegeId: formData.collegeId || undefined,
      });
      if (res.data?.success && res.data.stop) {
        const newStop = res.data.stop;
        setAllStops((prev) => {
          if (prev.some((s) => String(s._id) === String(newStop._id))) return prev;
          return [...prev, newStop].sort((a, b) => a.name.localeCompare(b.name));
        });
        handleAddStopToSequence(newStop._id);
        setShowNewStopModal(false);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error creating new stop.');
    } finally {
      setSavingStop(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSuperAdmin && !editId && !formData.collegeId) {
      alert('Please select a college for this route.');
      return;
    }
    if (formData.selectedStopIds.length < 2) {
      alert('Please add at least 2 stops in sequence so the road route can be calculated.');
      return;
    }

    setSaving(true);
    try {
      const stopsPayload = formData.selectedStopIds.map((sid, idx) => ({
        stop: sid,
        order: idx + 1,
        scheduledTimeOffsetMinutes: idx * 4,
      }));

      const payload = {
        collegeId: formData.collegeId || undefined,
        busNumber: formData.busNumber || formData.code,
        code: formData.code || formData.busNumber.replace(/\s+/g, '-'),
        name: formData.name,
        academicYear: formData.academicYear,
        startingLocation: formData.startingLocation,
        destination: formData.destination,
        morningPickupTime: formData.morningPickupTime,
        eveningDepartureTime: formData.eveningDepartureTime,
        color: formData.color,
        stops: stopsPayload,
      };

      if (editId) {
        await routeAPI.update(editId, payload);
      } else {
        await routeAPI.create(payload);
      }
      setShowModal(false);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving route.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecalculate = async (routeId) => {
    setRecalcLoading(true);
    try {
      const res = await routeAPI.recalculate(routeId);
      if (res.data.success) {
        await loadData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to calculate road route.');
    } finally {
      setRecalcLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this route?')) return;
    try {
      await routeAPI.delete(id);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting route.');
    }
  };

  const filteredRoutes = routes.filter((r) => {
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    return (
      r.name?.toLowerCase().includes(term) ||
      r.busNumber?.toLowerCase().includes(term) ||
      r.startingLocation?.toLowerCase().includes(term) ||
      r.collegeId?.collegeName?.toLowerCase().includes(term) ||
      r.stops?.some((s) => s.stop?.name?.toLowerCase().includes(term))
    );
  });

  const stopLookup = new Map(allStops.map((s) => [s._id, s]));

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-campus-royal text-[11px] font-bold mb-1">
            {isSuperAdmin ? 'Multi-College Route Manager' : user?.collegeName || 'College Transit'} • Academic Year 2026–27
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <Compass className="w-5 h-5 text-campus-royal" />
            Bus Route Management (Road Network)
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Build college-specific bus routes using shared predefined stops or create new stops on the map.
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
                placeholder="Filter by College..."
              />
            </div>
          )}
          <button
            onClick={() => setShowAllOnMap(!showAllOnMap)}
            className={`flex-1 sm:flex-none px-3.5 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              showAllOnMap
                ? 'bg-campus-navy text-white border-campus-navy'
                : 'bg-white text-campus-navy border-campus-border hover:bg-slate-50'
            }`}
          >
            <Layers className="w-4 h-4" />
            {showAllOnMap ? 'Single Route View' : `Show All ${routes.length} Routes`}
          </button>
          <button
            onClick={handleOpenAdd}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Route
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter bus number or stop..."
              className="w-full pl-10 pr-4 py-2.5 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20"
            />
          </div>

          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {loading ? (
              <div className="p-8 text-center text-xs text-campus-muted bg-white rounded-2xl border border-campus-border">
                Loading routes...
              </div>
            ) : filteredRoutes.length === 0 ? (
              <div className="p-8 text-center text-xs text-campus-muted bg-white rounded-2xl border border-campus-border">
                No routes found. Click "Add Route" to create one.
              </div>
            ) : (
              filteredRoutes.map((r) => {
                const isSelected = !showAllOnMap && selectedRoute?._id === r._id;
                return (
                  <div
                    key={r._id}
                    onClick={() => {
                      setShowAllOnMap(false);
                      setSelectedRoute(r);
                    }}
                    className={`p-4 rounded-2xl border cursor-pointer transition text-xs ${
                      isSelected
                        ? 'border-campus-royal bg-blue-50/50 shadow-soft'
                        : 'border-campus-border bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: r.color || '#2563EB' }}
                        ></span>
                        <span className="font-bold text-campus-navy">{r.busNumber || r.code}</span>
                        {r.collegeId?.collegeName && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-campus-teal font-semibold truncate max-w-[120px]">
                            {r.collegeId.code || r.collegeId.collegeName}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-campus-teal">
                        {r.distanceKm ? `${r.distanceKm} km` : 'Route'}
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-campus-dark mt-1.5">{r.name}</h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-campus-muted">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        AM: <strong className="text-campus-dark">{r.morningPickupTime}</strong>
                      </span>
                      <span>
                        PM: <strong className="text-campus-dark">{r.eveningDepartureTime}</strong>
                      </span>
                      <span>{r.stops?.length || 0} stops</span>
                    </div>

                    <div className="flex items-center justify-between mt-3 pt-2 border-t border-campus-border/60">
                      <span className="text-[11px] text-slate-500 truncate max-w-[180px]">
                        From: {r.startingLocation}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEdit(r);
                          }}
                          className="p-1.5 rounded-lg text-campus-muted hover:text-campus-navy hover:bg-slate-100"
                          title="Edit Route & Stop Order"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(r._id);
                          }}
                          className="p-1.5 rounded-lg text-campus-muted hover:text-rose-600 hover:bg-rose-50"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-bold text-campus-navy">
                  {showAllOnMap
                    ? `All ${routes.length} Road Routes`
                    : selectedRoute?.name || 'Select a Route'}
                </h2>
                {!showAllOnMap && selectedRoute && (
                  <p className="text-[11px] text-campus-muted">
                    {selectedRoute.startingLocation} → {selectedRoute.destination} • {selectedRoute.distanceKm} km (~{selectedRoute.estimatedDurationMinutes} mins)
                  </p>
                )}
              </div>

              {!showAllOnMap && selectedRoute && (
                <button
                  onClick={() => handleRecalculate(selectedRoute._id)}
                  disabled={recalcLoading}
                  className="px-3 py-1.5 rounded-xl border border-campus-border hover:bg-slate-50 text-xs font-semibold text-campus-navy flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${recalcLoading ? 'animate-spin' : ''}`} />
                  Recalculate Road Path
                </button>
              )}
            </div>

            {showAllOnMap ? (
              <UniversalMap routes={routes} height="480px" />
            ) : (
              <UniversalMap
                stops={selectedRoute?.stops || []}
                roadGeometry={selectedRoute?.roadGeometry || []}
                routeColor={selectedRoute?.color || '#2563EB'}
                routingStatus={selectedRoute?.routingStatus || 'ok'}
                routingError={selectedRoute?.routingError || ''}
                busNumber={selectedRoute?.busNumber || selectedRoute?.code || 'BUS'}
                height="420px"
              />
            )}
          </div>

          {!showAllOnMap && selectedRoute && (
            <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft">
              <h3 className="text-xs font-bold text-campus-navy uppercase tracking-wider mb-3">
                Exact Stop Sequence ({selectedRoute.stops?.length || 0} Stops)
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {(selectedRoute.stops || []).map((s, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-slate-50 text-campus-dark border-campus-border">
                      <span className="text-[10px] font-bold text-campus-muted">{idx + 1}.</span>
                      {s.stop?.name}
                    </span>
                    {idx < selectedRoute.stops.length - 1 && (
                      <span className="text-slate-400 text-xs">→</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Route Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-elevated border border-campus-border max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-campus-border">
              <h2 className="font-bold text-sm sm:text-base text-campus-navy">
                {editId ? `Edit Route: ${formData.busNumber || formData.code}` : 'Create College Bus Route'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-campus-navy p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {isSuperAdmin && !editId && (
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Select College</label>
                  <SearchableSelect
                    options={colleges}
                    value={formData.collegeId}
                    onChange={(val) => {
                      const col = colleges.find((c) => String(c._id) === String(val));
                      setFormData({
                        ...formData,
                        collegeId: val,
                        destination: col?.collegeName || formData.destination,
                      });
                    }}
                    placeholder="Select college..."
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Bus Number</label>
                  <input
                    type="text"
                    required
                    placeholder="BUS 21"
                    value={formData.busNumber}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        busNumber: e.target.value,
                        code: editId ? formData.code : e.target.value.replace(/\s+/g, '-').toUpperCase(),
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border uppercase font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Complete Route Name</label>
                  <input
                    type="text"
                    required
                    placeholder="BUS 21 – Tarnaka to Campus"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Starting Location</label>
                  <input
                    type="text"
                    required
                    value={formData.startingLocation}
                    onChange={(e) => setFormData({ ...formData, startingLocation: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Morning Pickup</label>
                  <input
                    type="text"
                    required
                    value={formData.morningPickupTime}
                    onChange={(e) => setFormData({ ...formData, morningPickupTime: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Evening Departure</label>
                  <input
                    type="text"
                    required
                    value={formData.eveningDepartureTime}
                    onChange={(e) => setFormData({ ...formData, eveningDepartureTime: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1.5">Route Map Color</label>
                <div className="flex flex-wrap items-center gap-2">
                  {ROUTE_COLOR_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setFormData({ ...formData, color: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-full border-2 transition ${
                        formData.color === hex ? 'border-slate-900 scale-110 shadow-md' : 'border-white'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Two-Column Stop Sequence Builder */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-campus-navy mb-1.5">
                    Ordered Stop Sequence ({formData.selectedStopIds.length})
                  </label>
                  <div className="border border-campus-border rounded-xl p-2.5 h-56 overflow-y-auto space-y-1.5 bg-slate-50">
                    {formData.selectedStopIds.length === 0 ? (
                      <p className="text-xs text-campus-muted text-center py-8">Add stops from the right list.</p>
                    ) : (
                      formData.selectedStopIds.map((sid, idx) => {
                        const st = stopLookup.get(sid);
                        return (
                          <div
                            key={sid}
                            className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white border border-campus-border text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-campus-navy text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="font-semibold text-campus-dark truncate">{st?.name || 'Stop'}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleMoveStop(idx, -1)}
                                disabled={idx === 0}
                                className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"
                                title="Move Up"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveStop(idx, 1)}
                                disabled={idx === formData.selectedStopIds.length - 1}
                                className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"
                                title="Move Down"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveStopFromSequence(sid)}
                                className="p-1 rounded text-rose-500 hover:bg-rose-50"
                                title="Remove"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-campus-navy">
                      Shared Predefined Stops
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewStopModal(true)}
                      className="text-[11px] font-bold text-campus-royal hover:underline flex items-center gap-1"
                    >
                      <MapPin className="w-3 h-3" />
                      + New Stop on Map
                    </button>
                  </div>
                  <input
                    type="text"
                    value={stopSearch}
                    onChange={(e) => setStopSearch(e.target.value)}
                    placeholder="Filter shared stops..."
                    className="w-full px-3 py-1.5 mb-2 text-xs rounded-lg border border-campus-border"
                  />
                  <div className="border border-campus-border rounded-xl p-2 h-44 overflow-y-auto space-y-1 bg-slate-50">
                    {allStops
                      .filter(
                        (s) =>
                          !formData.selectedStopIds.includes(s._id) &&
                          (s.name?.toLowerCase().includes(stopSearch.toLowerCase()) ||
                            s.area?.toLowerCase().includes(stopSearch.toLowerCase()))
                      )
                      .map((stop) => (
                        <button
                          key={stop._id}
                          type="button"
                          onClick={() => handleAddStopToSequence(stop._id)}
                          className="w-full text-left flex items-center justify-between p-2 rounded-lg bg-white hover:bg-blue-50 border border-campus-border text-xs transition"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-campus-dark truncate">{stop.name}</div>
                            <div className="text-[10px] text-campus-muted truncate">
                              {stop.area}
                              {stop.createdByCollege?.code ? ` • ${stop.createdByCollege.code}` : ''}
                            </div>
                          </div>
                          <span className="text-[10px] font-bold text-campus-royal shrink-0 ml-2">+ Add</span>
                        </button>
                      ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-4 border-t border-campus-border">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm disabled:opacity-60"
                >
                  {saving ? 'Calculating Road Path & Saving...' : 'Save Route & Calculate Roads'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inline New Stop on Map Modal */}
      {showNewStopModal && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-elevated border border-campus-border max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-campus-border">
              <h2 className="font-bold text-sm sm:text-base text-campus-navy">
                Create & Add Bus Stop on Map
              </h2>
              <button
                onClick={() => setShowNewStopModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-campus-navy"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <LocationPickerMap
              onSave={handleCreateInlineStop}
              onCancel={() => setShowNewStopModal(false)}
              saving={savingStop}
            />
          </div>
        </div>
      )}
    </div>
  );
}
