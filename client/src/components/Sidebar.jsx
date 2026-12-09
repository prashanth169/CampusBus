import React from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  LayoutDashboard,
  Navigation,
  MapPin,
  CalendarCheck,
  Bell,
  User,
  Radio,
  History,
  Users,
  Bus,
  ShieldCheck,
  Compass,
  BarChart3,
  Settings,
  X,
} from 'lucide-react';

export default function Sidebar({ isOpen, onClose }) {
  const { user } = useAuth();
  const role = user?.role;

  const studentLinks = [
    { to: '/student/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/student/tracking', label: 'Live Bus Tracking', icon: Navigation },
    { to: '/student/route', label: 'My Route & Stops', icon: Compass },
    { to: '/student/attendance', label: 'My Attendance', icon: CalendarCheck },
    { to: '/student/notifications', label: 'Notifications', icon: Bell },
    { to: '/student/profile', label: 'Student Profile', icon: User },
  ];

  const driverLinks = [
    { to: '/driver/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/driver/tracking', label: 'Live Location & Trip', icon: Radio },
    { to: '/driver/route', label: 'Assigned Route', icon: Compass },
    { to: '/driver/history', label: 'Trip History', icon: History },
    { to: '/driver/profile', label: 'Driver Profile', icon: User },
  ];

  const adminLinks = [
    { to: '/admin/dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
    { to: '/admin/fleet', label: 'Live Fleet Monitor', icon: Navigation },
    { to: '/admin/students', label: 'Students', icon: Users },
    { to: '/admin/drivers', label: 'Drivers', icon: ShieldCheck },
    { to: '/admin/buses', label: 'Buses', icon: Bus },
    { to: '/admin/routes', label: 'Routes', icon: Compass },
    { to: '/admin/stops', label: 'Bus Stops', icon: MapPin },
    { to: '/admin/trips', label: 'Trip Logs', icon: History },
    { to: '/admin/attendance', label: 'Attendance', icon: CalendarCheck },
    { to: '/admin/notifications', label: 'Broadcasts', icon: Bell },
    { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/admin/settings', label: 'Settings & Status', icon: Settings },
  ];

  let links = studentLinks;
  if (role === 'admin' || role === 'superadmin') {
    links = adminLinks;
  } else if (role === 'driver') {
    links = driverLinks;
  }

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-40 lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-campus-navy text-slate-300 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:static lg:z-0`}
      >
        {/* Brand header */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-campus-royal text-white flex items-center justify-center font-bold text-sm shadow-sm">
              CB
            </div>
            <div>
              <div className="font-bold text-white text-base tracking-tight leading-none">CampusBus</div>
              <div className="text-[10px] text-campus-teal font-medium uppercase tracking-wider mt-1">
                {role === 'superadmin' ? 'Super Admin' : role === 'admin' ? 'College Admin' : role}
              </div>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-white lg:hidden">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 py-4 px-3 overflow-y-auto space-y-1">
          <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Navigation
          </div>
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-campus-royal text-white shadow-sm font-semibold'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{link.label}</span>
              </NavLink>
            );
          })}
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-white/10 bg-campus-navy-dark text-[11px] text-slate-400">
          <div className="flex items-center justify-between">
            <span>Status</span>
            <span className="text-emerald-400 font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
              Live v1.0
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
