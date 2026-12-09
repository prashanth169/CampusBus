import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { collegeAPI } from '../../services/api';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { Bus, Lock, Mail, AlertCircle, ArrowRight, UserPlus, ShieldCheck } from 'lucide-react';

export default function Login() {
  const [role, setRole] = useState('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Google Sign-Up college selection step (if Google user doesn't have an account yet)
  const [pendingGoogleCredential, setPendingGoogleCredential] = useState(null);
  const [googleProfile, setGoogleProfile] = useState(null);
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  const { login, googleLogin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    collegeAPI
      .getAll()
      .then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      })
      .catch(() => {});
  }, []);

  const redirectByRole = (loggedInUser) => {
    if (loggedInUser.role === 'student') navigate('/student/dashboard');
    else if (loggedInUser.role === 'driver') navigate('/driver/dashboard');
    else navigate('/admin/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await login(email, password, role);
      if (res.success) {
        redirectByRole(res.user);
      } else {
        setError(res.message || 'Login failed. Please check your credentials.');
      }
    } catch (err) {
      const data = err.response?.data;
      if (data?.requiresOtpVerification && data?.email) {
        navigate('/register', { state: { verifyEmail: data.email } });
        return;
      }
      setError(data?.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (tokenPayload) => {
    const authPayload =
      typeof tokenPayload === 'string' ? { credential: tokenPayload } : tokenPayload || {};
    setError('');
    setLoading(true);
    try {
      const res = await googleLogin({ ...authPayload, role });
      if (res.needsCollegeSelection) {
        setPendingGoogleCredential(authPayload);
        setGoogleProfile(res.googleProfile);
      } else if (res.success && res.user) {
        redirectByRole(res.user);
      } else {
        setError(res.message || 'Google authentication failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteGoogleRegistration = async (e) => {
    e.preventDefault();
    if (!selectedCollegeId) {
      setError('Please select your college to continue.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const authPayload =
        typeof pendingGoogleCredential === 'string'
          ? { credential: pendingGoogleCredential }
          : pendingGoogleCredential || {};
      const res = await googleLogin({
        ...authPayload,
        collegeId: selectedCollegeId,
        role: 'student',
      });
      if (res.success && res.user) {
        redirectByRole(res.user);
      } else {
        setError(res.message || 'Could not complete Google registration.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete Google registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-campus-bg flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-campus-navy text-white shadow-card mb-3">
          <Bus className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-campus-navy">Campus Bus Mate</h1>
        <p className="mt-1 text-xs text-campus-muted">
          Multi-College Smart Bus Management & Live GPS Tracking
        </p>
      </div>

      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 shadow-card sm:rounded-2xl sm:px-10 border border-campus-border">
          {pendingGoogleCredential ? (
            <form onSubmit={handleCompleteGoogleRegistration} className="space-y-4">
              <div className="text-center pb-3 border-b border-campus-border">
                <h2 className="text-sm font-bold text-campus-navy">Complete Google Student Sign-Up</h2>
                <p className="text-xs text-campus-muted mt-1">
                  Signed in as <strong>{googleProfile?.email}</strong>. Select your college to continue.
                </p>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1.5">
                  Select Your College
                </label>
                <SearchableSelect
                  options={colleges}
                  value={selectedCollegeId}
                  onChange={setSelectedCollegeId}
                  placeholder="Search and select college..."
                  searchPlaceholder="Search college name or city..."
                />
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setPendingGoogleCredential(null);
                    setGoogleProfile(null);
                    setError('');
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-campus-border text-xs font-semibold text-campus-muted hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm disabled:opacity-70"
                >
                  {loading ? 'Creating Account...' : 'Complete Registration'}
                </button>
              </div>
            </form>
          ) : (
            <>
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
                    Email Address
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
                      placeholder="you@example.com"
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
                      placeholder="Enter your password"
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
                    <LoadingSpinner size="sm" color="white" inline label="Signing in..." />
                  ) : (
                    <>
                      <span>Sign In as {role.charAt(0).toUpperCase() + role.slice(1)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>

              {/* Google Sign-In */}
              <div className="mt-5">
                <div className="relative flex py-2 items-center">
                  <div className="flex-grow border-t border-campus-border"></div>
                  <span className="flex-shrink mx-3 text-[11px] font-medium text-campus-muted uppercase">
                    or
                  </span>
                  <div className="flex-grow border-t border-campus-border"></div>
                </div>
                <div className="mt-2">
                  <GoogleSignInButton
                    text="signin_with"
                    onCredential={handleGoogleCredential}
                    onError={(msg) => setError(msg)}
                    disabled={loading}
                    authenticating={loading}
                  />
                </div>
              </div>

              {/* Registration Links */}
              <div className="mt-6 pt-5 border-t border-campus-border space-y-2.5 text-center">
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                  <Link
                    to="/register"
                    className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-campus-border hover:border-campus-royal hover:bg-blue-50/40 text-xs font-semibold text-campus-navy transition"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-campus-royal" />
                    Student Registration
                  </Link>
                  <Link
                    to="/register/driver"
                    className="w-full sm:w-auto flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-campus-border hover:border-campus-teal hover:bg-teal-50/40 text-xs font-semibold text-campus-navy transition"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-campus-teal" />
                    Driver Request
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-campus-muted">
          Need details about the platform?{' '}
          <Link to="/about" className="font-semibold text-campus-royal hover:underline">
            About Campus Bus Mate
          </Link>
        </p>
      </div>
    </div>
  );
}
