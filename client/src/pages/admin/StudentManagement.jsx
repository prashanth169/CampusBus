import React, { useState, useEffect } from 'react';
import { studentAPI, busAPI, stopAPI, routeAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { smartFuzzyFilter } from '../../utils/fuzzySearch';
import { Users, Plus, Search, Edit2, Trash2, Download, X } from 'lucide-react';

export default function StudentManagement() {
  const { isSuperAdmin, user } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [students, setStudents] = useState([]);
  const [buses, setBuses] = useState([]);
  const [stops, setStops] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [editId, setEditId] = useState(null);
  const [formData, setFormData] = useState({
    collegeId: '',
    fullName: '',
    email: '',
    password: '',
    mobileNumber: '',
    rollNumber: '',
    department: 'Computer Science & Engineering',
    year: '1st Year',
    assignedBus: '',
    assignedStop: '',
    assignedRoute: '',
    guardianName: '',
    guardianPhone: '',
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
      const [stRes, bRes, sRes, rRes] = await Promise.all([
        studentAPI.getAll(params),
        busAPI.getAll(params),
        stopAPI.getAll(),
        routeAPI.getAll(params),
      ]);
      if (stRes.data.success) setStudents(stRes.data.students || []);
      if (bRes.data.success) setBuses(bRes.data.buses || []);
      if (sRes.data.success) setStops(sRes.data.stops || []);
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
      fullName: '',
      email: '',
      password: '',
      mobileNumber: '',
      rollNumber: '',
      department: 'Computer Science & Engineering',
      year: '1st Year',
      assignedBus: '',
      assignedStop: '',
      assignedRoute: '',
      guardianName: '',
      guardianPhone: '',
    });
    setShowModal(true);
  };

  const handleOpenEdit = (st) => {
    setEditId(st._id);
    setFormData({
      collegeId: st.collegeId?._id || st.collegeId || '',
      fullName: st.user?.fullName || '',
      email: st.user?.email || '',
      password: '',
      mobileNumber: st.user?.mobileNumber || '',
      rollNumber: st.rollNumber || '',
      department: st.department || 'Computer Science & Engineering',
      year: st.year || '1st Year',
      assignedBus: st.assignedBus?._id || '',
      assignedStop: st.assignedStop?._id || '',
      assignedRoute: st.assignedRoute?._id || '',
      guardianName: st.guardianName || '',
      guardianPhone: st.guardianPhone || '',
    });
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await studentAPI.update(editId, formData);
      } else {
        await studentAPI.create(formData);
      }
      setShowModal(false);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error saving student record.');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this student account?')) return;
    try {
      await studentAPI.delete(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error deleting student.');
    }
  };

  const exportCSV = () => {
    const headers = ['Roll Number,Full Name,Email,College,Mobile,Department,Year,Bus,Stop\n'];
    const rows = students.map(
      (s) =>
        `"${s.rollNumber}","${s.user?.fullName}","${s.user?.email}","${s.collegeId?.collegeName || ''}","${s.user?.mobileNumber || ''}","${s.department}","${s.year}","${s.assignedBus?.busNumber || ''}","${s.assignedStop?.name || ''}"`
    );
    const blob = new Blob([headers.concat(rows).join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campusbus_students_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const filtered = smartFuzzyFilter(students, search, [
    { name: 'rollNumber', weight: 2.2 },
    { name: 'user.fullName', weight: 2 },
    { name: 'user.email', weight: 1.5 },
    { name: 'department', weight: 1.3 },
    { name: 'collegeId.collegeName', weight: 1.2 },
    { name: 'assignedStop.name', weight: 1.4 },
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <Users className="w-5 h-5 text-campus-royal" />
            Student Directory Management
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Manage student registrations, departmental allocations, and bus seat assignments.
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
            onClick={exportCSV}
            className="px-3.5 py-2.5 rounded-xl border border-campus-border hover:bg-slate-50 transition text-xs font-semibold text-campus-dark flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-campus-muted" />
            Export CSV
          </button>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold transition shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Student
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border flex items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, roll no, email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>
          <span className="text-xs font-semibold text-campus-muted">
            Total: {filtered.length} Students
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-campus-muted">Loading students...</div>
        ) : (
          <>
            <div className="md:hidden divide-y divide-campus-border">
              {filtered.map((st) => (
                <div key={st._id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-campus-dark">{st.user?.fullName}</div>
                      <div className="font-mono text-[11px] font-semibold text-campus-royal">{st.rollNumber}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button onClick={() => handleOpenEdit(st)} className="p-1.5 rounded-lg border border-campus-border bg-slate-50 text-campus-navy">
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => handleDelete(st._id)} className="p-1.5 rounded-lg border border-campus-border bg-rose-50 text-rose-600">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[11px] text-campus-muted">{st.department} • {st.year}</div>
                  <div className="flex items-center justify-between pt-1 text-[11px]">
                    <span className="font-bold text-campus-navy">{st.assignedBus?.busNumber || 'Unassigned'}</span>
                    <span className="text-campus-teal font-medium">{st.assignedStop?.name || 'No Stop'}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-campus-border text-campus-muted uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">College</th>
                    <th className="py-3 px-4">Roll Number</th>
                    <th className="py-3 px-4">Department & Year</th>
                    <th className="py-3 px-4">Assigned Bus</th>
                    <th className="py-3 px-4">Pick-up Stop</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-campus-border">
                  {filtered.map((st) => (
                    <tr key={st._id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-campus-dark">{st.user?.fullName}</div>
                        <div className="text-[11px] text-campus-muted">{st.user?.email}</div>
                      </td>
                      <td className="py-3 px-4 text-campus-teal font-medium">
                        {st.collegeId?.collegeName || st.user?.collegeName || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-campus-royal">{st.rollNumber}</td>
                      <td className="py-3 px-4 text-campus-dark">
                        <div>{st.department}</div>
                        <div className="text-[11px] text-campus-muted">{st.year}</div>
                      </td>
                      <td className="py-3 px-4">
                        {st.assignedBus ? (
                          <span className="font-bold text-campus-navy">{st.assignedBus.busNumber}</span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-campus-teal font-medium">
                        {st.assignedStop?.name || 'Unassigned'}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleOpenEdit(st)}
                          className="p-1.5 rounded-lg border border-campus-border hover:bg-slate-100 text-campus-muted hover:text-campus-navy transition"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(st._id)}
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
                {editId ? 'Edit Student Details' : 'Add New Student'}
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
                    Initial Password (default: CampusBus@123)
                  </label>
                  <input
                    type="password"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    placeholder="CampusBus@123"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Roll Number</label>
                  <input
                    type="text"
                    required
                    value={formData.rollNumber}
                    onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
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
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Department</label>
                  <input
                    type="text"
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Year</label>
                  <select
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  >
                    <option value="1st Year">1st Year</option>
                    <option value="2nd Year">2nd Year</option>
                    <option value="3rd Year">3rd Year</option>
                    <option value="4th Year">4th Year</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Assigned Stop</label>
                  <select
                    value={formData.assignedStop}
                    onChange={(e) => setFormData({ ...formData, assignedStop: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                  >
                    <option value="">None (Unassigned)</option>
                    {stops.map((s) => (
                      <option key={s._id} value={s._id}>
                        {s.name}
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
                  Save Student
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
