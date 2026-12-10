import React, { useState, useEffect } from 'react';
import { busAPI, driverAPI, routeAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { smartFuzzyFilter } from '../../utils/fuzzySearch';
import { Bus, Plus, Search, Edit2, Trash2, Navigation, X } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function BusManagement() {
  const { isSuperAdmin, user } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [buses, setBuses] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formData, setFormData] = useState({
    collegeId: '',
    busNumber: '',
    registrationNumber: '',
    capacity: 45,
    model: 'Tata Starbus Ultra',
    assignedDriver: '',
    assignedRoute: '',
  });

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
      const [bRes, dRes, rRes] = await Promise.all([
        busAPI.getAll(params),
        driverAPI.getAll(params),
        routeAPI.getAll(params),
      ]);
      if (bRes.data.success) setBuses(bRes.data.buses || []);
      if (dRes.data.success) setDrivers(dRes.data.drivers || []);
      if (rRes.data.success) setRoutes(rRes.data.routes || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setEditId(null);
    setFormData({
      collegeId: selectedCollegeId || user?.collegeId || '',
      busNumber: '',
      registrationNumber: '',
      capacity: 45,
      model: 'Tata Starbus Ultra',
      assignedDriver: '',
      assignedRoute: '',
    });
    setShowModal(true);
  };

  const handleOpenEdit = (b) => {
    setEditId(b._id);
    setFormData({
      collegeId: b.collegeId?._id || b.collegeId || '',
      busNumber: b.busNumber || '',
      registrationNumber: b.registrationNumber || '',
      capacity: b.capacity || 45,
      model: b.model || '',
      assignedDriver: b.assignedDriver?._id || '',
      assignedRoute: b.assignedRoute?._id || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await busAPI.update(editId, formData);
      } else {
        await busAPI.create(formData);
      }
      setShowModal(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving bus.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this bus?')) return;
    try {
      await busAPI.delete(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting bus.');
    }
  };

  const filtered = smartFuzzyFilter(buses, search, [
    { name: 'busNumber', weight: 2.2 },
    { name: 'registrationNumber', weight: 2 },
    { name: 'model', weight: 1 },
    { name: 'collegeId.collegeName', weight: 1.2 },
    { name: 'assignedRoute.name', weight: 1.5 },
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <Bus className="w-5 h-5 text-campus-royal" />
            Bus Fleet Inventory Management
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Manage college buses, capacities, assigned drivers, and assigned routes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {isSuperAdmin && (
            <div className="w-full sm:w-64">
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
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Vehicle
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by bus number, registration..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs font-semibold text-campus-muted">
            Total: {filtered.length} Buses
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-campus-muted">Loading buses...</div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-campus-border">
              {filtered.map((b) => (
                <div key={b._id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm text-campus-navy">{b.busNumber}</span>
                      <span className="ml-2 font-mono text-[11px] text-campus-muted">{b.registrationNumber}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                        b.status === 'on_trip'
                          ? 'bg-emerald-100 text-emerald-800'
                          : b.status === 'active'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>
                  <div className="text-campus-teal font-medium">{b.assignedRoute?.name || 'No Route Assigned'}</div>
                  <div className="flex items-center justify-between pt-2 text-[11px] text-campus-muted">
                    <span>Driver: {b.assignedDriver?.user?.fullName || 'Unassigned'} • {b.capacity} Seats</span>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => handleOpenEdit(b)} className="p-1.5 rounded-lg border border-campus-border bg-slate-50 text-campus-navy">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(b._id)} className="p-1.5 rounded-lg border border-campus-border bg-rose-50 text-rose-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">Bus Identifier</th>
                    <th className="py-3 px-4">College</th>
                    <th className="py-3 px-4">Registration</th>
                    <th className="py-3 px-4">Capacity</th>
                    <th className="py-3 px-4">Assigned Driver</th>
                    <th className="py-3 px-4">Assigned Route</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-campus-border">
                  {filtered.map((b) => (
                    <tr key={b._id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-campus-navy text-sm">{b.busNumber}</div>
                        <div className="text-[11px] text-campus-muted">{b.model}</div>
                      </td>
                      <td className="py-3 px-4 text-campus-teal font-medium">
                        {b.collegeId?.collegeName || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-campus-dark">{b.registrationNumber || '—'}</td>
                      <td className="py-3 px-4 font-semibold text-campus-dark">{b.capacity} Seats</td>
                      <td className="py-3 px-4">
                        {b.assignedDriver ? (
                          <span className="font-medium text-campus-dark">{b.assignedDriver.user?.fullName}</span>
                        ) : (
                          <span className="text-slate-400">None</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-campus-teal font-medium">
                        {b.assignedRoute?.name || 'None'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                            b.status === 'on_trip'
                              ? 'bg-emerald-100 text-emerald-800'
                              : b.status === 'active'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <Link
                          to="/admin/fleet"
                          className="p-1.5 rounded-lg border border-campus-border hover:bg-slate-100 text-campus-royal inline-block"
                          title="View on Map"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          onClick={() => handleOpenEdit(b)}
                          className="p-1.5 rounded-lg border border-campus-border hover:bg-slate-100 text-campus-muted hover:text-campus-navy transition"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(b._id)}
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

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated border border-campus-border max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-campus-border">
              <h2 className="font-bold text-sm text-campus-navy">
                {editId ? 'Edit Vehicle' : 'Add New Vehicle'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-campus-navy">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {isSuperAdmin && !editId && (
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">College</label>
                  <SearchableSelect
                    options={colleges}
                    value={formData.collegeId}
                    onChange={(val) => setFormData({ ...formData, collegeId: val })}
                    placeholder="Select College..."
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">
                    Bus Number (e.g. BUS 21)
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.busNumber}
                    onChange={(e) => setFormData({ ...formData, busNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border uppercase font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">
                    Registration Number
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.registrationNumber}
                    onChange={(e) => setFormData({ ...formData, registrationNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border uppercase font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Capacity</label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    required
                    value={formData.capacity}
                    onChange={(e) => setFormData({ ...formData, capacity: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Model</label>
                  <input
                    type="text"
                    value={formData.model}
                    onChange={(e) => setFormData({ ...formData, model: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Assigned Driver</label>
                  <select
                    value={formData.assignedDriver}
                    onChange={(e) => setFormData({ ...formData, assignedDriver: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  >
                    <option value="">None (Unassigned)</option>
                    {drivers.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.user?.fullName} ({d.licenseNumber})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Assigned Route</label>
                  <select
                    value={formData.assignedRoute}
                    onChange={(e) => setFormData({ ...formData, assignedRoute: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  >
                    <option value="">None (Unassigned)</option>
                    {routes.map((r) => (
                      <option key={r._id} value={r._id}>
                        {r.code} - {r.name}
                      </option>
                    ))}
                  </select>
                </div>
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
                  Save Bus
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
