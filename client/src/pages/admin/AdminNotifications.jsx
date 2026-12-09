import React, { useState, useEffect } from 'react';
import { notificationAPI, busAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import { Bell, Send, CheckCircle2, Mail, MessageSquare } from 'lucide-react';

export default function AdminNotifications() {
  const { isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const [notifications, setNotifications] = useState([]);
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority] = useState('normal');
  const [targetRole, setTargetRole] = useState('all');
  const [selectedBusId, setSelectedBusId] = useState('');
  const [channelInApp, setChannelInApp] = useState(true);
  const [channelEmail, setChannelEmail] = useState(false);
  const [channelSms, setChannelSms] = useState(false);
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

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
      const busParams = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const [nRes, bRes] = await Promise.all([notificationAPI.getNotifications(), busAPI.getAll(busParams)]);
      if (nRes.data.success) setNotifications(nRes.data.notifications || []);
      if (bRes.data.success) setBuses(bRes.data.buses || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    setStatusMsg('');
    setDispatchLoading(true);

    try {
      const res = await notificationAPI.broadcast({
        collegeId: isSuperAdmin && selectedCollegeId ? selectedCollegeId : undefined,
        title,
        message,
        priority,
        targetRole,
        busId: selectedBusId || null,
        channels: {
          inApp: channelInApp,
          email: channelEmail,
          sms: channelSms,
        },
      });

      if (res.data.success) {
        setStatusMsg('Announcement dispatched successfully across selected channels!');
        setTitle('');
        setMessage('');
        loadData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error broadcasting announcement.');
    } finally {
      setDispatchLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-campus-navy flex items-center gap-2">
          <Bell className="w-5 h-5 text-campus-royal" />
          Multi-Channel Notification Dispatcher
        </h1>
        <p className="text-xs text-campus-muted mt-0.5">
          Broadcast instant transit updates, delay advisories, and emergency alerts via In-App Feed, Email (Nodemailer), and SMS (MSG91).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-campus-border shadow-soft h-fit">
          <h2 className="text-sm font-bold text-campus-navy mb-4 flex items-center gap-2">
            <Send className="w-4 h-4 text-campus-royal" />
            Compose Broadcast
          </h2>

          {statusMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs flex items-center gap-2 border border-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          <form onSubmit={handleBroadcast} className="space-y-4">
            {isSuperAdmin && (
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Target College</label>
                <SearchableSelect
                  options={colleges}
                  value={selectedCollegeId}
                  onChange={setSelectedCollegeId}
                  allowClear
                  clearLabel="All Colleges (Platform-Wide)"
                  placeholder="All Colleges"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">Announcement Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Schedule Update for Bus 14"
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">Message Content</label>
              <textarea
                rows="4"
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Type your message here..."
                className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
              ></textarea>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Target Audience</label>
                <select
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="all">Everyone</option>
                  <option value="student">Students Only</option>
                  <option value="driver">Drivers Only</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Specific Bus</label>
                <select
                  value={selectedBusId}
                  onChange={(e) => setSelectedBusId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border"
                >
                  <option value="">All Buses</option>
                  {buses.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.busNumber}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-campus-border space-y-2 text-xs">
              <span className="font-semibold text-campus-muted block text-[11px] uppercase tracking-wider">
                Delivery Channels
              </span>

              <label className="flex items-center gap-2 text-campus-dark cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={channelInApp}
                  onChange={(e) => setChannelInApp(e.target.checked)}
                  className="rounded text-campus-royal"
                />
                <span>In-App Real-Time Feed (Socket.IO)</span>
              </label>

              <label className="flex items-center gap-2 text-campus-dark cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={channelEmail}
                  onChange={(e) => setChannelEmail(e.target.checked)}
                  className="rounded text-campus-royal"
                />
                <span className="flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  Institutional Email (Gmail SMTP)
                </span>
              </label>

              <label className="flex items-center gap-2 text-campus-dark cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={channelSms}
                  onChange={(e) => setChannelSms(e.target.checked)}
                  className="rounded text-campus-royal"
                />
                <span className="flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                  SMS Gateway (MSG91)
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={dispatchLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-campus-navy hover:bg-campus-royal text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-2"
            >
              {dispatchLoading ? 'Dispatching...' : 'Broadcast Announcement'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-3 bg-white p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-campus-navy">Sent Announcements Log</h2>
            <span className="text-xs font-semibold text-campus-muted">{notifications.length} Broadcasts</span>
          </div>

          {loading ? (
            <div className="py-8 text-center text-xs text-campus-muted">Loading announcements...</div>
          ) : (
            <div className="flex-1 overflow-y-auto space-y-3 max-h-[520px] pr-1">
              {notifications.map((n) => (
                <div key={n._id} className="p-4 rounded-xl border border-campus-border bg-slate-50/50 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-campus-dark">{n.title}</span>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-campus-muted leading-relaxed">{n.message}</p>
                  <div className="flex items-center gap-3 pt-2 text-[10px] text-slate-500 font-medium border-t border-campus-border/60">
                    <span>Target: {(n.targetRole || 'all').toUpperCase()}</span>
                    {n.bus && <span>Bus: {n.bus.busNumber}</span>}
                    <span className="text-campus-teal font-semibold">
                      Channels:{' '}
                      {[
                        n.deliveryChannels?.inApp ? 'InApp' : null,
                        n.deliveryChannels?.email ? 'Email' : null,
                        n.deliveryChannels?.sms ? 'SMS' : null,
                      ]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
