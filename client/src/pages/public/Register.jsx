import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { authAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import LoadingSpinner from '../../components/LoadingSpinner';
import { getDepartmentsForCollege } from '../../utils/collegeDepartments';
import {
  Bus,
  User,
  Mail,
  Phone,
  Lock,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

const PASSWORD_RULES = [
  { label: 'At least 8 characters', test: (p) => p.length >= 8 },
  { label: 'One uppercase letter (A-Z)', test: (p) => /[A-Z]/.test(p) },
  { label: 'One lowercase letter (a-z)', test: (p) => /[a-z]/.test(p) },
  { label: 'One number (0-9)', test: (p) => /[0-9]/.test(p) },
  { label: 'One special character (!@#$...)', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
}

function isValidMobile(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

export default function Register() {
  const location = useLocation();
  const navigate = useNavigate();
  const { verifyOtpLogin, googleLogin, completeGoogleStudent } = useAuth();

  const initialVerifyEmail = location.state?.verifyEmail || '';
  const initialGoogleOnboarding = location.state?.googleOnboarding || null;

  const [step, setStep] = useState(
    initialGoogleOnboarding ? 'google_complete' : initialVerifyEmail ? 'otp' : 'form'
  ); // 'form' | 'otp' | 'google_complete'
  const [colleges, setColleges] = useState([]);
  const [formData, setFormData] = useState({
    fullName: initialGoogleOnboarding?.googleProfile?.fullName || '',
    email: initialGoogleOnboarding?.googleProfile?.email || initialVerifyEmail || '',
    mobileNumber: initialGoogleOnboarding?.googleProfile?.mobileNumber || '',
    collegeId: initialGoogleOnboarding?.inferredCollegeId || '',
    rollNumber: initialGoogleOnboarding?.googleProfile?.rollNumber || '',
    department: initialGoogleOnboarding?.googleProfile?.department || '',
    year: initialGoogleOnboarding?.googleProfile?.year || '1st Year',
    password: '',
    confirmPassword: '',
  });

  const [googleOnboarding, setGoogleOnboarding] = useState(initialGoogleOnboarding);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    collegeAPI
      .getAll()
      .then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const selectedCollegeObj = useMemo(
    () => colleges.find((c) => String(c._id) === String(formData.collegeId)) || null,
    [colleges, formData.collegeId]
  );

  const availableDepartments = useMemo(
    () => getDepartmentsForCollege(selectedCollegeObj),
    [selectedCollegeObj]
  );

  const handleCollegeChange = (val) => {
    setFormData((prev) => ({
      ...prev,
      collegeId: val,
      department: '',
    }));
  };

  const isDepartmentValid = useMemo(() => {
    if (!formData.collegeId) return false;
    if (availableDepartments.length > 0) {
      return availableDepartments.includes(formData.department);
    }
    return formData.department.trim().length > 0;
  }, [formData.collegeId, formData.department, availableDepartments]);

  const isLocalFormValid = useMemo(() => {
    return (
      formData.fullName.trim().length >= 2 &&
      isValidEmail(formData.email) &&
      isValidMobile(formData.mobileNumber) &&
      Boolean(formData.collegeId) &&
      formData.rollNumber.trim().length >= 2 &&
      isDepartmentValid &&
      PASSWORD_RULES.every((r) => r.test(formData.password)) &&
      formData.password === formData.confirmPassword
    );
  }, [formData, isDepartmentValid]);

  const isGoogleFormValid = useMemo(() => {
    return (
      Boolean(googleOnboarding?.googleRegistrationToken) &&
      formData.fullName.trim().length >= 2 &&
      isValidEmail(formData.email) &&
      isValidMobile(formData.mobileNumber) &&
      Boolean(formData.collegeId) &&
      formData.rollNumber.trim().length >= 2 &&
      isDepartmentValid
    );
  }, [googleOnboarding, formData, isDepartmentValid]);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!isLocalFormValid) {
      setError('Please complete all required registration fields with valid details.');
      return;
    }

    setLoading(true);
    try {
      const res = await authAPI.registerStudent(formData);
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setCooldown(res.data.cooldownSeconds || 60);
        setStep('otp');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed. Please check your details.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      const res = await verifyOtpLogin(formData.email, otp);
      if (res.success) {
        navigate('/student/dashboard');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0) return;
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await authAPI.resendOtp({ email: formData.email, purpose: 'student_registration' });
      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setCooldown(res.data.cooldownSeconds || 60);
      }
    } catch (err) {
      const retryAfter = err.response?.data?.retryAfterSeconds;
      if (retryAfter) setCooldown(retryAfter);
      setError(err.response?.data?.message || 'Could not resend OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (tokenPayload) => {
    const authPayload =
      typeof tokenPayload === 'string' ? { credential: tokenPayload } : tokenPayload || {};
    setError('');
    setSuccessMsg('');
    setLoading(true);
    try {
      const res = await googleLogin({
        ...authPayload,
        role: 'student',
      });
      if (res.registrationRequired) {
        setGoogleOnboarding(res);
        setFormData((prev) => ({
          ...prev,
          fullName: res.googleProfile?.fullName || prev.fullName || '',
          email: res.googleProfile?.email || '',
          mobileNumber: res.googleProfile?.mobileNumber || prev.mobileNumber || '',
          collegeId: res.inferredCollegeId || prev.collegeId || '',
          rollNumber: res.googleProfile?.rollNumber || prev.rollNumber || '',
          department: res.googleProfile?.department || '',
          year: res.googleProfile?.year || prev.year || '1st Year',
        }));
        setStep('google_complete');
      } else if (res.success && res.user) {
        navigate('/student/dashboard');
      } else {
        setError(res.message || 'Google sign-up failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Google sign-up failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteGoogleRegistration = async (e) => {
    e.preventDefault();
    if (!isGoogleFormValid) {
      setError('Please complete all required student fields before creating your account.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await completeGoogleStudent({
        googleRegistrationToken: googleOnboarding.googleRegistrationToken,
        fullName: formData.fullName.trim(),
        mobileNumber: formData.mobileNumber.trim(),
        collegeId: formData.collegeId,
        rollNumber: formData.rollNumber.trim() || undefined,
        department: formData.department,
        year: formData.year,
      });
      if (res.success && res.user) {
        navigate('/student/dashboard');
      } else {
        setError(res.message || 'Could not complete student registration.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Could not complete registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-campus-bg flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-campus-navy text-white shadow-card mb-3">
          <Bus className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-campus-navy">Student Registration</h1>
        <p className="mt-1 text-xs text-campus-muted">
          Create your Campus Bus Mate student account to track college buses in real time
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="bg-white py-8 px-6 shadow-card sm:rounded-2xl sm:px-10 border border-campus-border">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {step === 'form' && (
            <>
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Full Name *</label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      placeholder="Enter your full name"
                      className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Email Address *</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="you@example.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Mobile Number *</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="tel"
                        required
                        value={formData.mobileNumber}
                        onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                        placeholder="+91 98765 43210"
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Select College *</label>
                  <SearchableSelect
                    options={colleges}
                    value={formData.collegeId}
                    onChange={handleCollegeChange}
                    placeholder="Search and select your college..."
                    searchPlaceholder="Filter colleges by name or city..."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Roll Number *</label>
                    <input
                      type="text"
                      required
                      value={formData.rollNumber}
                      onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
                      placeholder="e.g. 1602-23-733-001"
                      className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white uppercase focus:outline-none focus:border-campus-royal"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Department *</label>
                    {availableDepartments.length > 0 ? (
                      <select
                        required
                        value={formData.department}
                        onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                        className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:border-campus-royal"
                      >
                        <option value="">Select branch...</option>
                        {availableDepartments.map((dept) => (
                          <option key={dept} value={dept}>
                            {dept}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        required
                        disabled={!formData.collegeId}
                        value={formData.department}
                        onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                        placeholder={formData.collegeId ? 'Enter branch / department' : 'Select college first'}
                        className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none disabled:opacity-60"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Year</label>
                    <select
                      value={formData.year}
                      onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                      className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-white"
                    >
                      {['1st Year', '2nd Year', '3rd Year', '4th Year'].map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Password *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        required
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Create strong password"
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Confirm Password *</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="password"
                        required
                        value={formData.confirmPassword}
                        onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                        placeholder="Confirm password"
                        className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                      />
                    </div>
                  </div>
                </div>

                {formData.password && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-campus-border grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {PASSWORD_RULES.map((rule) => {
                      const passed = rule.test(formData.password);
                      return (
                        <div
                          key={rule.label}
                          className={`text-[11px] flex items-center gap-1.5 ${
                            passed ? 'text-emerald-700 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${passed ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                          <span>{rule.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !isLocalFormValid}
                  className="w-full py-2.5 px-4 rounded-xl bg-campus-navy hover:bg-campus-royal text-white font-semibold text-xs shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <LoadingSpinner size="sm" color="white" inline label="Sending Verification OTP..." />
                  ) : (
                    'Create Account & Send Email OTP'
                  )}
                </button>
              </form>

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
                    text="continue_with"
                    onCredential={handleGoogleCredential}
                    onError={(msg) => setError(msg)}
                    disabled={loading}
                    authenticating={loading}
                  />
                </div>
              </div>
            </>
          )}

          {step === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="text-center pb-3 border-b border-campus-border">
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-campus-royal flex items-center justify-center mx-auto mb-2">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-bold text-campus-navy">Verify Your Email Address</h2>
                <p className="text-xs text-campus-muted mt-1">
                  Enter the 6-digit OTP sent to <strong>{formData.email}</strong> (valid for 5 minutes)
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">6-Digit OTP Code</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  placeholder="123456"
                  className="w-full px-4 py-3 text-center text-lg font-mono font-bold tracking-[0.4em] rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otp.length < 6}
                className="w-full py-2.5 px-4 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white font-bold text-xs shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading ? (
                  <LoadingSpinner size="sm" color="white" inline label="Verifying OTP..." />
                ) : (
                  'Verify OTP & Activate Account'
                )}
              </button>

              <div className="flex items-center justify-between text-xs pt-2">
                <button
                  type="button"
                  onClick={() => setStep('form')}
                  className="text-campus-muted hover:text-campus-navy font-medium"
                >
                  Change details
                </button>
                <button
                  type="button"
                  disabled={cooldown > 0 || loading}
                  onClick={handleResendOtp}
                  className="inline-flex items-center gap-1 font-semibold text-campus-royal hover:underline disabled:text-slate-400 disabled:no-underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
                </button>
              </div>
            </form>
          )}

          {step === 'google_complete' && (
            <form onSubmit={handleCompleteGoogleRegistration} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                {googleOnboarding?.googleProfile?.avatar ? (
                  <img
                    src={googleOnboarding.googleProfile.avatar}
                    alt={formData.fullName}
                    className="w-9 h-9 rounded-full border border-emerald-300 object-cover"
                  />
                ) : (
                  <ShieldCheck className="w-6 h-6 text-emerald-600 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-900">Google Account Verified</div>
                  <div className="text-[11px] text-emerald-800 truncate">{formData.email}</div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Full Name *</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={formData.fullName}
                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                    placeholder="Enter your full name"
                    className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:border-campus-royal"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Verified Google Email</label>
                  <input
                    type="email"
                    readOnly
                    value={formData.email}
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-100 text-slate-600 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Mobile Number *</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      required
                      value={formData.mobileNumber}
                      onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                      placeholder="10-digit mobile number"
                      className="w-full pl-10 pr-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:border-campus-royal"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Select College *</label>
                <SearchableSelect
                  options={colleges}
                  value={formData.collegeId}
                  onChange={handleCollegeChange}
                  placeholder="Search and select your college..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Roll Number *</label>
                  <input
                    type="text"
                    required
                    value={formData.rollNumber}
                    onChange={(e) => setFormData({ ...formData, rollNumber: e.target.value })}
                    placeholder="Enter roll number"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Department *</label>
                  {availableDepartments.length > 0 ? (
                    <select
                      required
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:border-campus-royal"
                    >
                      <option value="">Select branch...</option>
                      {availableDepartments.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      disabled={!formData.collegeId}
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      placeholder={formData.collegeId ? 'Enter branch / department' : 'Select college first'}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white disabled:opacity-60"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Year</label>
                  <select
                    value={formData.year}
                    onChange={(e) => setFormData({ ...formData, year: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border bg-white"
                  >
                    {['1st Year', '2nd Year', '3rd Year', '4th Year'].map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setGoogleOnboarding(null);
                    setStep('form');
                    setError('');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-campus-border text-xs font-semibold text-campus-muted hover:bg-slate-50"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={loading || !isGoogleFormValid}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <LoadingSpinner size="sm" color="white" inline label="Creating Student Account..." />
                  ) : (
                    'Create Account'
                  )}
                </button>
              </div>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-campus-border text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-campus-muted hover:text-campus-navy transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Already have an account? Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
