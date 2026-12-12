import React, { useState, useEffect } from 'react';
import { studentAPI, authAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import LoadingSpinner from '../../components/LoadingSpinner';
import NotificationPreferencesCard from '../../components/NotificationPreferencesCard';
import { getDepartmentsForCollege } from '../../utils/collegeDepartments';
import { User, Bus, MapPin, ShieldCheck, Lock, Phone, Mail, CheckCircle2, AlertCircle, Save } from 'lucide-react';

export default function StudentProfile() {
  const { user, refreshUser } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Editable profile state
  const [editForm, setEditForm] = useState({ fullName: '', mobileNumber: '', department: '', year: '', rollNumber: '' });
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [passLoading, setPassLoading] = useState(false);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await studentAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        setEditForm({
          fullName: res.data.student?.user?.fullName || user?.fullName || '',
          mobileNumber: res.data.student?.user?.mobileNumber || user?.mobileNumber || '',
          department: res.data.student?.department || '',
          year: res.data.student?.year || '',
          rollNumber: res.data.student?.rollNumber || '',
        });
      }
    } catch (err) {
      console.warn(err);
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setProfileSaving(true);
    try {
      const res = await studentAPI.updateMyProfile(editForm);
      if (res.data.success) {
        setData((prev) => ({ ...(prev || {}), student: res.data.student }));
        await refreshUser();
        setProfileMsg('Profile updated successfully.');
      }
    } catch (err) {
      setProfileErr(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    setPassLoading(true);

    try {
      const res = await authAPI.changePassword({ currentPassword, newPassword });
      if (res.data.success) {
        if (res.data.token) {
          localStorage.setItem('campusbus_token', res.data.token);
        }
        setPassMsg('Password updated successfully!');
        setCurrentPassword('');
        setNewPassword('');
      }
    } catch (err) {
      setPassErr(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setPassLoading(false);
    }
  };

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading student profile..." />;
  }

  const student = data?.student;
  const bus = data?.bus;
  const route = data?.route;
  const stop = data?.assignedStop;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <User className="w-5 h-5 text-campus-royal" />
          Student Transit Profile
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Your registered student credentials, digital transit pass, and emergency contacts.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Personal Info Card */}
        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-campus-navy text-white flex items-center justify-center font-bold text-xl shadow-sm">
              {user?.fullName?.charAt(0) || 'S'}
            </div>
            <div>
              <h2 className="text-base font-bold text-campus-dark">{user?.fullName}</h2>
              <p className="text-xs text-campus-muted">{student?.department}</p>
              <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                Verified Student
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-campus-border space-y-2.5 text-xs">
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Roll Number</span>
              <span className="font-bold text-campus-dark font-mono">{student?.rollNumber}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Academic Year</span>
              <span className="font-semibold text-campus-dark">{student?.year}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Institutional Email</span>
              <span className="font-semibold text-campus-dark">{user?.email}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Mobile Number</span>
              <span className="font-semibold text-campus-dark">{user?.mobileNumber || 'Not provided'}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">College Campus</span>
              <span className="font-semibold text-campus-dark">{user?.collegeName}</span>
            </div>
          </div>
        </div>

        {/* Digital Bus Pass Card */}
        <div className="bg-gradient-to-br from-campus-navy to-[#1f3f6e] text-white p-6 rounded-2xl shadow-card flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bus className="w-5 h-5 text-campus-teal" />
                <span className="font-bold text-sm tracking-tight">Digital Bus Pass</span>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                Active Pass
              </span>
            </div>

            <div className="mt-6 space-y-3 text-xs">
              <div>
                <span className="text-[10px] text-slate-300 block uppercase tracking-wider">Assigned Bus</span>
                <span className="font-bold text-lg text-white">{bus?.busNumber || 'Unassigned'}</span>
                <span className="text-[11px] text-slate-300 ml-2">({bus?.registrationNumber || 'Pending'})</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-300 block uppercase tracking-wider">Route</span>
                <span className="font-semibold text-white">{route?.name || 'City Express'}</span>
              </div>

              <div>
                <span className="text-[10px] text-slate-300 block uppercase tracking-wider">Boarding Stop</span>
                <span className="font-semibold text-white">{stop?.name || 'Assigned Stop'}</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-300">
            <span>Pass Holder: {user?.fullName}</span>
            <span className="font-mono">ID: {student?.rollNumber}</span>
          </div>
        </div>
      </div>

      {/* Guardian & Emergency Contacts */}
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <h2 className="text-sm font-bold text-campus-navy mb-4">Guardian & Emergency Contacts</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-campus-border">
            <span className="text-campus-muted block text-[11px]">Guardian Name</span>
            <span className="font-bold text-campus-dark text-sm block mt-0.5">
              {student?.guardianName || 'Parent / Guardian'}
            </span>
            <span className="text-campus-muted flex items-center gap-1 mt-1 text-[11px]">
              <Phone className="w-3 h-3" />
              {student?.guardianPhone || 'Not Registered'}
            </span>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-campus-border">
            <span className="text-campus-muted block text-[11px]">Emergency Contact</span>
            <span className="font-bold text-campus-dark text-sm block mt-0.5">
              {student?.emergencyContact || '+919876543290'}
            </span>
            <span className="text-campus-muted block mt-1 text-[11px]">Campus 24/7 Transit Dispatch</span>
          </div>
        </div>
      </div>

      {/* Edit Personal Profile */}
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <h2 className="text-sm font-bold text-campus-navy mb-4 flex items-center gap-2">
          <User className="w-4 h-4 text-campus-royal" />
          Edit Personal Details
        </h2>

        {profileMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs flex items-center gap-2 border border-emerald-200">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {profileMsg}
          </div>
        )}
        {profileErr && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-800 text-xs flex items-center gap-2 border border-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {profileErr}
          </div>
        )}

        <form onSubmit={handleProfileSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={editForm.fullName}
              onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Mobile Number</label>
            <input
              type="tel"
              value={editForm.mobileNumber}
              onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
              placeholder="+91..."
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Department</label>
            {getDepartmentsForCollege(data?.college).length > 0 ? (
              <select
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
              >
                <option value="">Select branch...</option>
                {getDepartmentsForCollege(data?.college).map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                placeholder="e.g. CSE"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
              />
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Academic Year</label>
            <input
              type="text"
              value={editForm.year}
              onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
              placeholder="e.g. 3rd Year"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={profileSaving}
              className="px-5 py-2.5 bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-semibold rounded-xl transition flex items-center gap-2 disabled:opacity-60"
            >
              {profileSaving ? (
                <LoadingSpinner size="xs" color="white" inline label="Saving Profile..." />
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Password Management */}
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <h2 className="text-sm font-bold text-campus-navy mb-4 flex items-center gap-2">
          <Lock className="w-4 h-4 text-campus-royal" />
          Update Password
        </h2>

        {passMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs flex items-center gap-2 border border-emerald-200">
            <CheckCircle2 className="w-4 h-4" />
            {passMsg}
          </div>
        )}
        {passErr && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-800 text-xs flex items-center gap-2 border border-rose-200">
            <AlertCircle className="w-4 h-4" />
            {passErr}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal transition"
            />
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={passLoading}
              className="px-5 py-2.5 bg-campus-navy hover:bg-campus-royal text-white text-xs font-semibold rounded-xl transition"
            >
              {passLoading ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>

      <NotificationPreferencesCard />
    </div>
  );
}
