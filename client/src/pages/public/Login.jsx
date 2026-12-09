import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Bus, Lock, Mail, AlertCircle, ArrowRight, ShieldCheck, CheckCircle2 } from 'lucide-react';

export default function Login() {
  const [role, setRole] = useState('student'); // 'student' | 'driver' | 'admin'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await login(email, password, role);
      if (res.success) {
        if (res.user.role === 'student') navigate('/student/dashboard');
        else if (res.user.role === 'driver') navigate('/driver/dashboard');
        else navigate('/admin/dashboard');
      } else {
        setError(res.message || 'Login failed. Please check your credentials.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = (demoRole, demoEmail, demoPass) => {
    setRole(demoRole);
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="min-h-screen bg-campus-bg flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-campus-navy text-white shadow-card mb-3">
          <Bus className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-campus-navy">CampusBus – VCE Transit</h2>
        <p className="mt-1 text-xs text-campus-muted">
          Vasavi College of Engineering, Ibrahimbagh, Hyderabad • 2026–27
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-card sm:rounded-2xl sm:px-10 border border-campus-border">
          {/* Role Selector Tabs */}
          <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
            {[
              { id: 'student', label: 'Student' },
              { id: 'driver', label: 'Driver' },
              { id: 'admin', label: 'Administrator' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setRole(tab.id);
                  setError('');
                }}
                className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${
                  role === tab.id
                    ? 'bg-white text-campus-navy shadow-sm'
                    : 'text-campus-muted hover:text-campus-dark'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">
                Institutional Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={
                    role === 'student'
                      ? 'student@campusbus.edu'
                      : role === 'driver'
                      ? 'driver@campusbus.edu'
                      : 'admin@campusbus.edu'
                  }
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal transition"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-campus-dark">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-[11px] font-medium text-campus-royal hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="block w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-campus-navy hover:bg-campus-royal text-white font-semibold text-xs shadow-sm hover:shadow-card transition flex items-center justify-center gap-2 disabled:opacity-70"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <span>Sign In as {role.charAt(0).toUpperCase() + role.slice(1)}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Demo Logins Section */}
          <div className="mt-6 pt-5 border-t border-campus-border">
            <p className="text-[11px] font-semibold text-campus-muted uppercase tracking-wider mb-2 text-center">
              Quick Demo 1-Click Fill
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleQuickDemo('student', 'student@campusbus.edu', 'Student@123')}
                className="p-2 text-[11px] font-medium rounded-lg border border-campus-border hover:border-campus-royal hover:bg-blue-50/50 text-campus-dark transition text-center"
              >
                🎓 Student
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('driver', 'driver@campusbus.edu', 'Driver@123')}
                className="p-2 text-[11px] font-medium rounded-lg border border-campus-border hover:border-campus-royal hover:bg-blue-50/50 text-campus-dark transition text-center"
              >
                🚌 Driver
              </button>
              <button
                type="button"
                onClick={() => handleQuickDemo('admin', 'admin@campusbus.edu', 'Admin@123')}
                className="p-2 text-[11px] font-medium rounded-lg border border-campus-border hover:border-campus-royal hover:bg-blue-50/50 text-campus-dark transition text-center"
              >
                ⚡ Admin
              </button>
            </div>
          </div>
        </div>

        <p className="mt-4 text-center text-xs text-campus-muted">
          Need details about the platform?{' '}
          <Link to="/about" className="font-semibold text-campus-royal hover:underline">
            About CampusBus
          </Link>
        </p>
      </div>
    </div>
  );
}
