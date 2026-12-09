import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { notificationAPI } from '../services/api';
import useClickOutside from '../hooks/useClickOutside';
import LogoutConfirmModal from './LogoutConfirmModal';
import { Bell, WifiOff, RefreshCw, User, LogOut, CheckCircle2, AlertTriangle, Menu } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

export default function Navbar({ onToggleSidebar }) {
  const { user, logout, socketStatus, unreadCount, setUnreadCount } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const navigate = useNavigate();

  const notifMenuRef = useRef(null);
  const userMenuRef = useRef(null);

  useClickOutside(notifMenuRef, () => setShowNotifications(false), showNotifications);
  useClickOutside(userMenuRef, () => setShowUserMenu(false), showUserMenu);

  useEffect(() => {
    if (user) {
      fetchNotifications();
    }
  }, [user]);

  const fetchNotifications = async () => {
    try {
      const res = await notificationAPI.getNotifications();
      if (res.data.success) {
        setNotifications(res.data.notifications.slice(0, 5));
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch (err) {
      console.warn('Error fetching notifications:', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationAPI.markAllAsRead();
      setUnreadCount(0);
      fetchNotifications();
    } catch (e) {
      console.error(e);
    }
  };

  const handleRequestLogout = () => {
    setShowUserMenu(false);
    setShowNotifications(false);
    setShowLogoutModal(true);
  };

  const handleConfirmLogout = async () => {
    setShowLogoutModal(false);
    await logout();
    navigate('/login');
  };

  const getStatusBadge = () => {
    if (socketStatus === 'connected') {
      return (
        <span className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
          Live Sync
        </span>
      );
    }
    if (socketStatus === 'reconnecting') {
      return (
        <span className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full">
          <RefreshCw className="w-3 h-3 animate-spin" />
          Reconnecting
        </span>
      );
    }
    return (
      <span className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-full">
        <WifiOff className="w-3 h-3" />
        Offline
      </span>
    );
  };

  const collegeLabel =
    user?.role === 'superadmin'
      ? 'Platform Super Admin'
      : user?.collegeName || 'Multi-College Transit';

  return (
    <>
      <header className="h-16 bg-white border-b border-campus-border sticky top-0 z-30 px-4 sm:px-6 flex items-center justify-between shadow-soft">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="lg:hidden p-2 rounded-lg text-campus-muted hover:bg-slate-100 hover:text-campus-dark transition shrink-0"
            aria-label="Toggle Navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-campus-navy flex items-center justify-center text-white shadow-sm font-bold text-lg shrink-0">
              CB
            </div>
            <div className="flex items-center min-w-0">
              <span className="text-lg font-bold text-campus-navy tracking-tight whitespace-nowrap">
                Campus Bus Mate
              </span>
              <span className="hidden md:inline-block ml-2.5 text-xs font-medium text-campus-teal bg-teal-50 px-2.5 py-0.5 rounded border border-teal-200 truncate max-w-[220px]">
                {collegeLabel}
              </span>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-4 shrink-0">
          {/* Real-time Socket Indicator */}
          <div className="hidden sm:block">{getStatusBadge()}</div>

          {/* Notifications Dropdown */}
          <div className="relative" ref={notifMenuRef}>
            <button
              type="button"
              onClick={() => {
                setShowNotifications((prev) => !prev);
                setShowUserMenu(false);
              }}
              className="p-2 rounded-lg text-campus-muted hover:bg-slate-100 hover:text-campus-dark transition relative"
              title="Notifications"
              aria-expanded={showNotifications}
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-bounce">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-campus-border rounded-xl shadow-elevated z-50 overflow-hidden">
                <div className="p-3.5 border-b border-campus-border flex items-center justify-between bg-slate-50">
                  <span className="font-semibold text-sm text-campus-dark">Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs text-campus-royal hover:underline font-medium"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-campus-border">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-campus-muted">No notifications yet.</div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n._id} className="p-3.5 hover:bg-slate-50 transition">
                        <div className="flex items-start gap-2.5">
                          <div className="mt-0.5 text-campus-royal">
                            {n.type === 'delay' ? (
                              <AlertTriangle className="w-4 h-4 text-amber-500" />
                            ) : n.type === 'emergency' ? (
                              <AlertTriangle className="w-4 h-4 text-rose-500" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4 text-campus-royal" />
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="text-xs font-semibold text-campus-dark">{n.title}</div>
                            <p className="text-xs text-campus-muted mt-0.5 line-clamp-2">{n.message}</p>
                            <span className="text-[10px] text-slate-400 mt-1 block">
                              {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Profile Dropdown */}
          <div className="relative" ref={userMenuRef}>
            <button
              type="button"
              onClick={() => {
                setShowUserMenu((prev) => !prev);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-slate-100 transition"
              aria-expanded={showUserMenu}
              aria-label="Profile Menu"
            >
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt={user.fullName}
                  className="w-8 h-8 rounded-full object-cover border border-campus-border"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-campus-royal text-white flex items-center justify-center font-bold text-sm">
                  {user?.fullName?.charAt(0)?.toUpperCase() || 'U'}
                </div>
              )}
              <div className="hidden md:block text-left">
                <div className="text-xs font-bold text-campus-dark leading-tight">{user?.fullName}</div>
                <div className="text-[11px] text-campus-muted capitalize">{user?.role}</div>
              </div>
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white border border-campus-border rounded-xl shadow-elevated z-50 py-1.5 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-campus-border">
                  <p className="text-xs font-bold text-campus-dark truncate">{user?.fullName}</p>
                  <p className="text-[11px] text-campus-muted truncate">{user?.email}</p>
                  {user?.collegeName && (
                    <p className="text-[10px] font-semibold text-campus-teal truncate mt-0.5">{user.collegeName}</p>
                  )}
                </div>
                <Link
                  to={
                    user?.role === 'admin' || user?.role === 'superadmin'
                      ? '/admin/settings'
                      : user?.role === 'driver'
                      ? '/driver/profile'
                      : '/student/profile'
                  }
                  onClick={() => setShowUserMenu(false)}
                  className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-campus-dark hover:bg-slate-50 transition"
                >
                  <User className="w-4 h-4 text-campus-muted" />
                  My Profile
                </Link>
                <button
                  type="button"
                  onClick={handleRequestLogout}
                  className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs text-rose-600 hover:bg-rose-50 transition border-t border-campus-border font-semibold"
                >
                  <LogOut className="w-4 h-4" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <LogoutConfirmModal
        isOpen={showLogoutModal}
        onCancel={() => setShowLogoutModal(false)}
        onConfirm={handleConfirmLogout}
      />
    </>
  );
}
