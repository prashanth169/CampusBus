import React, { useState, useEffect } from 'react';
import { notificationAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  isPushSupported,
  subscribeToWebPush,
  unsubscribeFromWebPush,
} from '../utils/pushNotifications';
import { Bell, BellOff, CheckCircle2, AlertCircle } from 'lucide-react';

const ROLE_PREFERENCE_ITEMS = {
  student: [
    { key: 'tripStarted', label: 'Bus Trip Started', desc: 'Alert when your assigned bus starts its journey.' },
    { key: 'busApproaching', label: 'Bus Approaching Stop', desc: 'Alert as your bus approaches your boarding stop.' },
    { key: 'etaDelay', label: 'Delays & Significant ETA Changes', desc: 'Traffic delays or route schedule updates.' },
    { key: 'tripCancelled', label: 'Trip Cancelled', desc: 'Immediate alert if a scheduled trip is cancelled.' },
    { key: 'routeChanges', label: 'Route Changes', desc: 'Updates to stops or temporary route modifications.' },
  ],
  driver: [
    { key: 'routeChanges', label: 'Route & Schedule Updates', desc: 'Alerts when an admin updates routes or schedules.' },
    { key: 'tripCancelled', label: 'Trip Status Changes', desc: 'Operational cancellations or dispatch overrides.' },
    { key: 'etaDelay', label: 'Transit Broadcasts', desc: 'Urgent fleet-wide announcements.' },
  ],
  admin: [
    { key: 'driverRequests', label: 'New Driver Access Requests', desc: 'Alert when a driver registers for approval.' },
    { key: 'etaDelay', label: 'Delays & Emergency Alerts', desc: 'High-priority trip delay & SOS notifications.' },
    { key: 'tripCancelled', label: 'Trip Cancellations', desc: 'Alerts when a driver cancels an active trip.' },
  ],
};

export default function NotificationPreferencesCard() {
  const { user } = useAuth();
  const supported = isPushSupported();
  const [subscribed, setSubscribed] = useState(false);
  const [permission, setPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'default'
  );
  const [preferences, setPreferences] = useState({
    tripStarted: true,
    busApproaching: true,
    etaDelay: true,
    tripCancelled: true,
    routeChanges: true,
    driverRequests: true,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    notificationAPI
      .getPushStatus()
      .then((res) => {
        if (res.data?.success) {
          setSubscribed(Boolean(res.data.subscribed));
          if (res.data.preferences) {
            setPreferences((prev) => ({ ...prev, ...res.data.preferences }));
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleEnablePush = async () => {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await subscribeToWebPush(preferences);
      setSubscribed(true);
      setPermission(window.Notification?.permission || 'granted');
      setMessage('Browser push notifications enabled on this device.');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Unable to enable push notifications.');
      setPermission(window.Notification?.permission || 'default');
    } finally {
      setBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await unsubscribeFromWebPush();
      setSubscribed(false);
      setMessage('Push notifications paused on this device.');
    } catch (err) {
      setError('Failed to disable push notifications.');
    } finally {
      setBusy(false);
    }
  };

  const togglePref = async (key) => {
    const nextPrefs = { ...preferences, [key]: !preferences[key] };
    setPreferences(nextPrefs);
    setError('');
    try {
      await notificationAPI.updatePushPreferences({ preferences: nextPrefs });
      setMessage('Notification preferences saved.');
    } catch {
      setError('Could not save preference.');
    }
  };

  const roleKey = user?.role === 'superadmin' ? 'admin' : user?.role || 'student';
  const items = ROLE_PREFERENCE_ITEMS[roleKey] || ROLE_PREFERENCE_ITEMS.student;

  return (
    <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-campus-border">
        <div>
          <h2 className="text-sm font-bold text-campus-navy flex items-center gap-2">
            <Bell className="w-4 h-4 text-campus-royal" />
            App & Browser Push Notifications
          </h2>
          <p className="text-xs text-campus-muted mt-0.5">
            Receive real-time CampusBus alerts even when the app is minimized or installed on your home screen.
          </p>
        </div>

        {supported ? (
          subscribed ? (
            <button
              type="button"
              onClick={handleDisablePush}
              disabled={busy}
              className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <BellOff className="w-3.5 h-3.5" />
              {busy ? 'Updating...' : 'Disable Push Alerts'}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <Bell className="w-3.5 h-3.5" />
              {busy ? 'Enabling...' : 'Enable Push Alerts'}
            </button>
          )
        ) : (
          <span className="text-[11px] font-semibold text-campus-muted bg-slate-100 px-3 py-1 rounded-lg">
            Push Unsupported in Browser
          </span>
        )}
      </div>

      {permission === 'denied' && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            Browser notification permission is blocked. Allow notifications for this site in your browser settings, then click Enable Push Alerts.
          </span>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="divide-y divide-campus-border">
        {items.map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0 cursor-pointer"
          >
            <div>
              <div className="text-xs font-bold text-campus-dark">{item.label}</div>
              <div className="text-[11px] text-campus-muted">{item.desc}</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(preferences[item.key])}
              onChange={() => togglePref(item.key)}
              className="w-4 h-4 rounded text-campus-royal focus:ring-campus-royal cursor-pointer"
            />
          </label>
        ))}
      </div>
    </div>
  );
}
