import React, { useState, useEffect } from 'react';
import { driverAPI, authAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import LoadingSpinner from '../../components/LoadingSpinner';
import NotificationPreferencesCard from '../../components/NotificationPreferencesCard';
import { User, Bus, ShieldCheck, Lock, Phone, CheckCircle2, AlertCircle, Star } from 'lucide-react';

export default function DriverProfile() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [passLoading, setPassLoading] = useState(false);

  useEffect(() => {
    fetchDriverProfile();
  }, []);

  const fetchDriverProfile = async () => {
    try {
      const res = await driverAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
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
      setPassErr(err.response?.data?.message || 'Error updating password.');
    } finally {
      setPassLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text="Loading driver profile..." />
      </div>
    );
  }

  const driver = data?.driver;
  const bus = data?.bus;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <User className="w-5 h-5 text-campus-royal" />
          Driver Operator Profile
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Verified institutional driver record, license parameters, and safety credentials.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Info Card */}
        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 rounded-2xl bg-campus-navy text-white flex items-center justify-center font-bold text-xl shadow-sm">
              {user?.fullName?.charAt(0) || 'D'}
            </div>
            <div>
              <h2 className="text-base font-bold text-campus-dark">{user?.fullName}</h2>
              <div className="flex items-center gap-1 text-amber-500 font-bold text-xs mt-0.5">
                <Star className="w-3.5 h-3.5 fill-current" />
                <span>{driver?.rating || 4.9} Rating</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-campus-border space-y-2.5 text-xs">
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Driving License</span>
              <span className="font-bold text-campus-dark font-mono">{driver?.licenseNumber}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Experience</span>
              <span className="font-semibold text-campus-dark">{driver?.experienceYears || 5} Years</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Contact Phone</span>
              <span className="font-semibold text-campus-dark">{user?.mobileNumber}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Assigned Bus</span>
              <span className="font-bold text-campus-royal">{bus?.busNumber || 'None'}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-campus-muted">Emergency Dispatch</span>
              <span className="font-semibold text-campus-dark">{driver?.emergencyContact || '+919876543299'}</span>
            </div>
          </div>
        </div>

        {/* Assigned Vehicle Card */}
        <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Bus className="w-5 h-5 text-campus-royal" />
                <h3 className="font-bold text-sm text-campus-navy">Assigned Vehicle Details</h3>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Authorized
              </span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-campus-muted block text-[11px]">Bus Identification</span>
                <span className="font-bold text-base text-campus-navy">{bus?.busNumber || 'Unassigned'}</span>
              </div>
              <div>
                <span className="text-campus-muted block text-[11px]">Registration Number</span>
                <span className="font-mono font-bold text-campus-dark">{bus?.registrationNumber || 'Pending'}</span>
              </div>
              <div>
                <span className="text-campus-muted block text-[11px]">Passenger Capacity</span>
                <span className="font-semibold text-campus-dark">{bus?.capacity || 45} Seats</span>
              </div>
              <div>
                <span className="text-campus-muted block text-[11px]">Vehicle Model</span>
                <span className="font-semibold text-campus-dark">{bus?.model || 'Tata Starbus Ultra'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Update Password */}
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <h2 className="text-sm font-bold text-campus-navy mb-4 flex items-center gap-2">
          <Lock className="w-4 h-4 text-campus-royal" />
          Update Security Password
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
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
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
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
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
