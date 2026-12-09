import React, { useState, useEffect } from 'react';
import { driverAPI, busAPI } from '../../services/api';
import { ShieldCheck, Plus, Search, Edit2, Trash2, Bus, Star, X } from 'lucide-react';

export default function DriverManagement() {
  const [drivers, setDrivers] = useState([]);
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    mobileNumber: '',
    licenseNumber: '',
    experienceYears: 5,
    assignedBus: '',
    emergencyContact: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [dRes, bRes] = await Promise.all([driverAPI.getAll(), busAPI.getAll()]);
      if (dRes.data.success) setDrivers(dRes.data.drivers);
      if (bRes.data.success) setBuses(bRes.data.buses);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenAdd = () => {
    setEditId(null);
    setFormData({
      fullName: '',
      email: '',
      password: '',
      mobileNumber: '',
      licenseNumber: '',
      experienceYears: 5,
      assignedBus: '',
      emergencyContact: '',
    });
    setShowModal(true);
  };

  const handleOpenEdit = (d) => {
    setEditId(d._id);
    setFormData({
      fullName: d.user?.fullName || '',
      email: d.user?.email || '',
      password: '',
      mobileNumber: d.user?.mobileNumber || '',
      licenseNumber: d.licenseNumber || '',
      experienceYears: d.experienceYears || 5,
      assignedBus: d.assignedBus?._id || '',
      emergencyContact: d.emergencyContact || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await driverAPI.update(editId, formData);
      } else {
        await driverAPI.create(formData);
      }
      setShowModal(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving driver.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this driver?')) return;
    try {
      await driverAPI.delete(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting driver.');
    }
  };

  const filtered = drivers.filter((d) => {
    const q = search.toLowerCase();
    return (
      d.licenseNumber.toLowerCase().includes(q) ||
      d.user?.fullName.toLowerCase().includes(q) ||
      d.user?.email.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-campus-royal" />
            Driver Registry Management
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Manage qualified vehicle operators, licensing compliance, and assigned buses.
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="px-4 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Driver
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, license no..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs font-semibold text-campus-muted">
            Total: {filtered.length} Drivers
          </span>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-campus-border">
          {filtered.map((d) => (
            <div key={d._id} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-campus-dark">{d.user?.fullName}</div>
                  <div className="font-mono text-[11px] text-campus-muted">{d.licenseNumber}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                    d.status === 'on_duty' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'
                  }`}
                >
                  {d.status}
                </span>
              </div>
              <div className="flex items-center justify-between pt-1 text-[11px]">
                <span className="font-bold text-campus-royal">{d.assignedBus?.busNumber || 'Unassigned'}</span>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => handleOpenEdit(d)} className="p-1.5 rounded-lg border border-campus-border bg-slate-50 text-campus-navy">
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => handleDelete(d._id)} className="p-1.5 rounded-lg border border-campus-border bg-rose-50 text-rose-600">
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
                <th className="py-3 px-4">Driver Name</th>
                <th className="py-3 px-4">License Number</th>
                <th className="py-3 px-4">Assigned Vehicle</th>
                <th className="py-3 px-4">Experience</th>
                <th className="py-3 px-4">Rating</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-campus-border">
              {filtered.map((d) => (
                <tr key={d._id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4">
                    <div className="font-bold text-campus-dark">{d.user?.fullName}</div>
                    <div className="text-[11px] text-campus-muted">{d.user?.mobileNumber || d.user?.email}</div>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-campus-dark">{d.licenseNumber}</td>
                  <td className="py-3 px-4">
                    {d.assignedBus ? (
                      <span className="font-bold text-campus-royal">{d.assignedBus.busNumber}</span>
                    ) : (
                      <span className="text-slate-400">Unassigned</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-campus-dark">{d.experienceYears} Years</td>
                  <td className="py-3 px-4 font-semibold text-amber-500 flex items-center gap-1">
                    <Star className="w-3 h-3 fill-current" />
                    {d.rating || 4.8}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold capitalize ${
                        d.status === 'on_duty'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {d.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      onClick={() => handleOpenEdit(d)}
                      className="p-1.5 rounded-lg border border-campus-border hover:bg-slate-100 text-campus-muted hover:text-campus-navy transition"
                      title="Edit"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDelete(d._id)}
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
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-elevated border border-campus-border max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-campus-border">
              <h2 className="font-bold text-sm text-campus-navy">
                {editId ? 'Edit Driver' : 'Add New Driver'}
              </h2>
              <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-campus-navy">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              </div>

              {!editId && (
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">
                    Initial Password (default: Driver@123)
                  </label>
                  <input
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="Driver@123"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">License Number</label>
                  <input
                    type="text"
                    required
                    value={formData.licenseNumber}
                    onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border uppercase font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={formData.mobileNumber}
                    onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Experience (Years)</label>
                  <input
                    type="number"
                    min="1"
                    value={formData.experienceYears}
                    onChange={(e) => setFormData({ ...formData, experienceYears: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Assigned Bus</label>
                  <select
                    value={formData.assignedBus}
                    onChange={(e) => setFormData({ ...formData, assignedBus: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  >
                    <option value="">None (Unassigned)</option>
                    {buses.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.busNumber} ({b.registrationNumber})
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
                  Save Driver
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
