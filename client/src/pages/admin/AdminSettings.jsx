import React, { useState, useEffect } from 'react';
import { analyticsAPI, authAPI } from '../../services/api';
import LoadingSpinner from '../../components/LoadingSpinner';
import NotificationPreferencesCard from '../../components/NotificationPreferencesCard';
import { Settings, Database, Mail, MessageSquare, Map, CheckCircle2, AlertCircle, Lock, ShieldCheck } from 'lucide-react';

export default function AdminSettings() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');

  useEffect(() => {
    fetchHealth();
  }, []);

  const fetchHealth = async () => {
    try {
      const res = await analyticsAPI.getSystemHealth();
      if (res.data.success) {
        setHealth(res.data.health);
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

    if (newPassword !== confirmPassword) {
      setPassErr('New password and confirm password must match.');
      return;
    }

    try {
      const res = await authAPI.changePassword({ currentPassword, newPassword, confirmPassword });
      if (res.data.success) {
        if (res.data.token) {
          localStorage.setItem('campusbus_token', res.data.token);
        }
        setPassMsg('Admin password updated successfully.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch (err) {
      setPassErr(err.response?.data?.message || 'Error updating password.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text="Loading system health..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <Settings className="w-5 h-5 text-campus-royal" />
          System Settings & External Integration Health
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Live verification of database connectivity, email/SMS OTP gateways, Google OAuth, and map engines.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-campus-royal" />
              <span className="font-bold text-xs text-campus-navy">MongoDB Database</span>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {health?.database?.status || 'Operational'}
            </span>
          </div>
          <p className="text-xs text-campus-dark font-medium">{health?.database?.mode}</p>
          <p className="text-[11px] text-campus-muted mt-1">
            Multi-college relational schemas and indexes active.
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-campus-teal" />
              <span className="font-bold text-xs text-campus-navy">Email Gateway (Nodemailer)</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                health?.email?.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {health?.email?.status}
            </span>
          </div>
          <p className="text-xs text-campus-dark font-medium">{health?.email?.provider}</p>
          <p className="text-[11px] text-campus-muted mt-1">
            Sender: <span className="font-mono text-campus-dark">{health?.email?.sender}</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-indigo-600" />
              <span className="font-bold text-xs text-campus-navy">SMS Gateway (MSG91)</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                health?.sms?.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {health?.sms?.status}
            </span>
          </div>
          <p className="text-xs text-campus-dark font-medium">{health?.sms?.provider}</p>
          <p className="text-[11px] text-campus-muted mt-1">
            Sender ID: <span className="font-mono text-campus-dark">{health?.sms?.senderId}</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span className="font-bold text-xs text-campus-navy">Google OAuth & Maps</span>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              {health?.googleOAuth?.configured ? 'OAuth Active' : 'OAuth Pending'}
            </span>
          </div>
          <p className="text-xs text-campus-dark font-medium">{health?.googleMaps?.provider}</p>
          <p className="text-[11px] text-campus-muted mt-1">
            OAuth 2.0: {health?.googleOAuth?.status}
          </p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft">
        <h2 className="text-sm font-bold text-campus-navy mb-4 flex items-center gap-2">
          <Lock className="w-4 h-4 text-campus-royal" />
          Update Administrator Security Password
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

        <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Strong password"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-campus-dark mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              className="px-5 py-2.5 bg-campus-navy hover:bg-campus-royal text-white text-xs font-semibold rounded-xl transition"
            >
              Update Admin Password
            </button>
          </div>
        </form>
      </div>

      <NotificationPreferencesCard />
    </div>
  );
}
