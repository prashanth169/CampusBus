import React, { useState, useEffect } from 'react';
import { notificationAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import LoadingSpinner from '../../components/LoadingSpinner';
import { Bell, AlertTriangle, CheckCircle2, Clock, Check } from 'lucide-react';

export default function StudentNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const { user, setUnreadCount } = useAuth();

  useEffect(() => {
    fetchNotifications();
  }, []);

  const fetchNotifications = async () => {
    try {
      const res = await notificationAPI.getNotifications();
      if (res.data.success) {
        setNotifications(res.data.notifications);
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch (err) {
      console.warn(err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAsRead = async (id) => {
    try {
      await notificationAPI.markAsRead(id);
      fetchNotifications();
    } catch (e) {
      console.error(e);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationAPI.markAllAsRead();
      fetchNotifications();
    } catch (e) {
      console.error(e);
    }
  };

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') {
      return !n.isReadBy?.includes(user?._id || user?.id);
    }
    return true;
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text="Loading notifications..." />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
            <Bell className="w-5 h-5 text-campus-royal" />
            Transit Announcements & Alerts
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Real-time notifications regarding delays, route adjustments, and schedule changes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 p-1 text-xs">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                filter === 'all' ? 'bg-white text-campus-navy shadow-sm' : 'text-campus-muted'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                filter === 'unread' ? 'bg-white text-campus-navy shadow-sm' : 'text-campus-muted'
              }`}
            >
              Unread
            </button>
          </div>

          <button
            onClick={handleMarkAllRead}
            className="px-3 py-1.5 rounded-xl border border-campus-border hover:bg-slate-50 transition text-xs font-semibold text-campus-dark"
          >
            Mark all read
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-campus-border text-campus-muted text-xs">
            No notifications found in this view.
          </div>
        ) : (
          filtered.map((n) => {
            const isRead = n.isReadBy?.includes(user?._id || user?.id);
            return (
              <div
                key={n._id}
                className={`p-4 sm:p-5 rounded-2xl border transition shadow-soft ${
                  !isRead ? 'bg-blue-50/40 border-blue-200' : 'bg-white border-campus-border'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 p-2 rounded-xl bg-white border border-campus-border shadow-xs">
                      {n.type === 'delay' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      ) : n.type === 'emergency' ? (
                        <AlertTriangle className="w-4 h-4 text-rose-500" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-campus-royal" />
                      )}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-xs text-campus-dark">{n.title}</h3>
                        {!isRead && (
                          <span className="w-2 h-2 rounded-full bg-campus-royal"></span>
                        )}
                      </div>
                      <p className="text-xs text-campus-muted mt-1 leading-relaxed">{n.message}</p>
                      <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(n.createdAt).toLocaleString()}
                        </span>
                        {n.bus && <span>Bus: {n.bus.busNumber}</span>}
                      </div>
                    </div>
                  </div>

                  {!isRead && (
                    <button
                      onClick={() => handleMarkAsRead(n._id)}
                      className="p-1.5 rounded-lg border border-campus-border hover:bg-white text-campus-muted hover:text-campus-navy transition"
                      title="Mark as read"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
