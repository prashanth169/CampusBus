import React, { useState, useEffect } from 'react';
import { driverAPI, busAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import {
  ShieldCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  Star,
  X,
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  MapPin,
} from 'lucide-react';

export default function DriverManagement() {
  const { isSuperAdmin, user } = useAuth();
  const [activeTab, setActiveTab] = useState('drivers'); // 'drivers' | 'requests'
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [drivers, setDrivers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [requestStatusFilter, setRequestStatusFilter] = useState('PENDING');
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionBanner, setActionBanner] = useState('');

  // Add/Edit Driver Modal
  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    mobileNumber: '',
    licenseNumber: '',
    licenseDetails: '',
    address: '',
    experienceYears: 5,
    assignedBus: '',
    emergencyContact: '',
    collegeId: '',
  });

  // Reject Request Modal
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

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
      const [dRes, rRes, bRes] = await Promise.all([
        driverAPI.getAll(params),
        driverAPI.getRequests(params),
        busAPI.getAll(params),
      ]);
      if (dRes.data.success) setDrivers(dRes.data.drivers || []);
      if (rRes.data.success) setRequests(rRes.data.requests || []);
      if (bRes.data.success) setBuses(bRes.data.buses || []);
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
      licenseDetails: '',
      address: '',
      experienceYears: 5,
      assignedBus: '',
      emergencyContact: '',
      collegeId: selectedCollegeId || user?.collegeId || '',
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
      licenseDetails: d.licenseDetails || '',
      address: d.address || '',
      experienceYears: d.experienceYears || 5,
      assignedBus: d.assignedBus?._id || '',
      emergencyContact: d.emergencyContact || '',
      collegeId: d.collegeId?._id || d.collegeId || '',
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
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving driver.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this driver?')) return;
    try {
      await driverAPI.delete(id);
      await loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting driver.');
    }
  };

  const handleApproveRequest = async (reqItem) => {
    try {
      const res = await driverAPI.approveRequest(reqItem._id, {});
      if (res.data.success) {
        setActionBanner(res.data.message);
        await loadData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error approving driver request.');
    }
  };

  const handleRejectRequest = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      const res = await driverAPI.rejectRequest(rejectTarget._id, {
        reason: rejectReason.trim() || 'Application rejected by college administrator.',
      });
      if (res.data.success) {
        setActionBanner(res.data.message);
        setRejectTarget(null);
        setRejectReason('');
        await loadData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error rejecting driver request.');
    }
  };

  const pendingCount = requests.filter((r) => r.status === 'PENDING').length;

  const filteredDrivers = drivers.filter((d) => {
    const q = search.toLowerCase();
    return (
      d.licenseNumber?.toLowerCase().includes(q) ||
      d.user?.fullName?.toLowerCase().includes(q) ||
      d.user?.email?.toLowerCase().includes(q)
    );
  });

  const filteredRequests = requests.filter((r) => {
    if (requestStatusFilter && r.status !== requestStatusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.fullName?.toLowerCase().includes(q) ||
      r.email?.toLowerCase().includes(q) ||
      r.licenseNumber?.toLowerCase().includes(q) ||
      r.collegeId?.collegeName?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-campus-royal" />
            Driver Registry & Access Requests
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            {isSuperAdmin
              ? 'Review driver registration requests and manage fleet operators across colleges.'
              : `Manage approved drivers and review access requests for ${user?.collegeName || 'your college'}.`}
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
            Add Driver
          </button>
        </div>
      </div>

      {actionBanner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center justify-between">
          <span>{actionBanner}</span>
          <button onClick={() => setActionBanner('')} className="font-bold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-campus-border pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('drivers')}
          className={`px-4 py-2 rounded-t-xl text-xs font-bold transition ${
            activeTab === 'drivers'
              ? 'bg-white text-campus-navy border border-b-0 border-campus-border'
              : 'text-campus-muted hover:text-campus-dark'
          }`}
        >
          Approved Drivers ({drivers.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('requests')}
          className={`px-4 py-2 rounded-t-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === 'requests'
              ? 'bg-white text-campus-navy border border-b-0 border-campus-border'
              : 'text-campus-muted hover:text-campus-dark'
          }`}
        >
          <span>Driver Access Requests</span>
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
              {pendingCount} Pending
            </span>
          )}
        </button>
      </div>

      {/* Approved Drivers Tab */}
      {activeTab === 'drivers' && (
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
              Total: {filteredDrivers.length} Drivers
            </span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-campus-muted">Loading drivers...</div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-campus-border">
                {filteredDrivers.map((d) => (
                  <div key={d._id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-campus-dark">{d.user?.fullName}</div>
                        <div className="font-mono text-[11px] text-campus-muted">{d.licenseNumber}</div>
                        {d.collegeId?.collegeName && (
                          <div className="text-[11px] text-campus-teal font-semibold">{d.collegeId.collegeName}</div>
                        )}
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
                      <th className="py-3 px-4">College</th>
                      <th className="py-3 px-4">License Number</th>
                      <th className="py-3 px-4">Assigned Vehicle</th>
                      <th className="py-3 px-4">Experience</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-campus-border">
                    {filteredDrivers.map((d) => (
                      <tr key={d._id} className="hover:bg-slate-50/50">
                        <td className="py-3 px-4">
                          <div className="font-bold text-campus-dark">{d.user?.fullName}</div>
                          <div className="text-[11px] text-campus-muted">{d.user?.mobileNumber || d.user?.email}</div>
                        </td>
                        <td className="py-3 px-4 text-campus-teal font-medium">
                          {d.collegeId?.collegeName || d.user?.collegeName || '—'}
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
            </>
          )}
        </div>
      )}

      {/* Driver Access Requests Tab */}
      {activeTab === 'requests' && (
        <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-campus-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              {['PENDING', 'APPROVED', 'REJECTED', ''].map((st) => (
                <button
                  key={st || 'ALL'}
                  type="button"
                  onClick={() => setRequestStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                    requestStatusFilter === st
                      ? 'bg-campus-navy text-white'
                      : 'bg-slate-100 text-campus-muted hover:text-campus-dark'
                  }`}
                >
                  {st || 'All Requests'}
                </button>
              ))}
            </div>
            <span className="text-xs font-semibold text-campus-muted">{filteredRequests.length} Request(s)</span>
          </div>

          <div className="divide-y divide-campus-border">
            {filteredRequests.length === 0 ? (
              <div className="py-12 text-center text-xs text-campus-muted">
                No {requestStatusFilter ? requestStatusFilter.toLowerCase() : ''} driver access requests found.
              </div>
            ) : (
              filteredRequests.map((reqItem) => (
                <div key={reqItem._id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-campus-navy">{reqItem.fullName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                          reqItem.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : reqItem.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {reqItem.status === 'PENDING' && <Clock className="w-3 h-3" />}
                        {reqItem.status === 'APPROVED' && <CheckCircle2 className="w-3 h-3" />}
                        {reqItem.status === 'REJECTED' && <XCircle className="w-3 h-3" />}
                        {reqItem.status}
                      </span>
                      <span className="text-[11px] font-semibold text-campus-teal bg-teal-50 px-2 py-0.5 rounded">
                        {reqItem.collegeId?.collegeName}
                      </span>
                    </div>

                    <div className="text-campus-muted flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span>Email: <strong className="text-campus-dark">{reqItem.email}</strong></span>
                      <span>Mobile: <strong className="text-campus-dark">{reqItem.mobileNumber}</strong></span>
                      <span>Exp: <strong className="text-campus-dark">{reqItem.experienceYears} yrs</strong></span>
                    </div>

                    <div className="text-campus-muted flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5 text-campus-royal" />
                        Licence: <strong className="font-mono text-campus-dark">{reqItem.licenseNumber}</strong> ({reqItem.licenseDetails})
                      </span>
                    </div>

                    <div className="text-campus-muted flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{reqItem.address}</span>
                    </div>

                    {reqItem.rejectionReason && reqItem.status === 'REJECTED' && (
                      <div className="text-[11px] text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200 inline-block">
                        Rejection Reason: {reqItem.rejectionReason}
                      </div>
                    )}
                  </div>

                  {reqItem.status === 'PENDING' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApproveRequest(reqItem)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Approve Driver
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRejectTarget(reqItem);
                          setRejectReason('');
                        }}
                        className="px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-campus-border">
            <h2 className="font-bold text-sm text-campus-navy mb-1">
              Reject Driver Request: {rejectTarget.fullName}
            </h2>
            <p className="text-xs text-campus-muted mb-4">
              Provide a reason that will be sent to the applicant by email.
            </p>
            <form onSubmit={handleRejectRequest} className="space-y-4">
              <textarea
                rows="3"
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Driving licence details could not be verified..."
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Driver Modal */}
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
