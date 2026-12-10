import React, { useState, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { driverAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import LoadingSpinner from '../../components/LoadingSpinner';
import { ShieldCheck, AlertCircle, CheckCircle2, ArrowLeft } from 'lucide-react';

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || '').trim());
}

function isValidMobile(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function isStrongPassword(p) {
  return (
    p.length >= 8 &&
    /[A-Z]/.test(p) &&
    /[a-z]/.test(p) &&
    /[0-9]/.test(p) &&
    /[^A-Za-z0-9]/.test(p)
  );
}

export default function DriverRegister() {
  const location = useLocation();
  const navigate = useNavigate();
  const { googleLogin } = useAuth();

  const initialGoogleOnboarding =
    location.state?.googleOnboarding?.role === 'driver'
      ? location.state.googleOnboarding
      : null;

  const [colleges, setColleges] = useState([]);
  const [submittedInfo, setSubmittedInfo] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleOnboarding, setGoogleOnboarding] = useState(initialGoogleOnboarding);

  const [formData, setFormData] = useState({
    fullName: initialGoogleOnboarding?.googleProfile?.fullName || '',
    email: initialGoogleOnboarding?.googleProfile?.email || '',
    mobileNumber: '',
    licenseNumber: '',
    licenseDetails: '',
    licenseExpiry: '',
    address: '',
    collegeId: '',
    experienceYears: 2,
    emergencyContact: '',
    additionalDetails: '',
    password: '',
    confirmPassword: '',
  });

  useEffect(() => {
    collegeAPI
      .getAll()
      .then((res) => {
        if (res.data?.success) setColleges(res.data.colleges || []);
      })
      .catch(() => {});
  }, []);

  const isGoogleMode = Boolean(googleOnboarding?.googleRegistrationToken);

  const isFormValid = useMemo(() => {
    const baseValid =
      formData.fullName.trim().length >= 2 &&
      isValidEmail(formData.email) &&
      isValidMobile(formData.mobileNumber) &&
      Boolean(formData.collegeId) &&
      formData.licenseNumber.trim().length >= 5 &&
      formData.licenseDetails.trim().length >= 3 &&
      formData.address.trim().length >= 5;

    if (!baseValid) return false;
    if (isGoogleMode) return true;
    return isStrongPassword(formData.password) && formData.password === formData.confirmPassword;
  }, [formData, isGoogleMode]);

  const handleGoogleCredential = async (tokenPayload) => {
    const authPayload =
      typeof tokenPayload === 'string' ? { credential: tokenPayload } : tokenPayload || {};
    setError('');
    setLoading(true);
    try {
      const res = await googleLogin({ ...authPayload, role: 'driver' });
      if (res.registrationRequired) {
        setGoogleOnboarding(res);
        setFormData((prev) => ({
          ...prev,
          fullName: prev.fullName || res.googleProfile?.fullName || '',
          email: res.googleProfile?.email || '',
        }));
      } else if (res.success && res.user) {
        // Existing approved driver logs straight in
        navigate('/driver/dashboard');
      } else {
        setError(res.message || 'Google authentication failed.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Google authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isFormValid) {
      setError('Please complete all required driver and licence fields accurately.');
      return;
    }

    setLoading(true);
    try {
      const res = isGoogleMode
        ? await driverAPI.registerGoogle({
            ...formData,
            googleRegistrationToken: googleOnboarding.googleRegistrationToken,
          })
        : await driverAPI.register(formData);

      if (res.data.success) {
        setSubmittedInfo(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit driver registration request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-campus-bg flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-xl text-center">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-campus-navy text-white shadow-card mb-3">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-campus-navy">Driver Access Request</h1>
        <p className="mt-1 text-xs text-campus-muted">
          Submit your driving credentials to request access to a college transport fleet
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-xl">
        <div className="bg-white py-8 px-6 shadow-card sm:rounded-2xl sm:px-10 border border-campus-border">
          {submittedInfo ? (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h2 className="text-base font-bold text-campus-navy">Request Submitted (Pending Approval)</h2>
              <p className="text-xs text-campus-muted leading-relaxed">
                {submittedInfo.message}
              </p>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
                Status: <strong>{submittedInfo.request?.status || 'PENDING'}</strong> • You will receive an email once the{' '}
                <strong>{submittedInfo.request?.collegeName}</strong> administrator reviews your request.
              </div>
              <Link
                to="/login"
                className="inline-block px-5 py-2.5 rounded-xl bg-campus-navy text-white text-xs font-semibold"
              >
                Return to Login
              </Link>
            </div>
          ) : (
            <div className="space-y-5">
              {!isGoogleMode && (
                <div>
                  <GoogleSignInButton
                    text="continue_with"
                    onCredential={handleGoogleCredential}
                    onError={(msg) => setError(msg)}
                    disabled={loading}
                    authenticating={loading}
                  />
                  <div className="relative flex py-3 items-center">
                    <div className="flex-grow border-t border-campus-border"></div>
                    <span className="flex-shrink mx-3 text-[11px] font-medium text-campus-muted uppercase">
                      or register with email &amp; password
                    </span>
                    <div className="flex-grow border-t border-campus-border"></div>
                  </div>
                </div>
              )}

              {isGoogleMode && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-900">Google Account Verified (Driver Onboarding)</div>
                    <div className="text-[11px] text-emerald-800 truncate">
                      {formData.email} • Complete all licence &amp; personal details to submit for admin approval.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGoogleOnboarding(null);
                      setFormData((p) => ({ ...p, email: '' }));
                    }}
                    className="text-[11px] font-semibold text-emerald-900 underline shrink-0"
                  >
                    Switch
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      placeholder="Driver full name"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">
                      {isGoogleMode ? 'Verified Google Email' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      readOnly={isGoogleMode}
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="driver@example.com"
                      className={`w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border ${
                        isGoogleMode ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      value={formData.mobileNumber}
                      onChange={(e) => setFormData({ ...formData, mobileNumber: e.target.value })}
                      placeholder="+91 98480 00000"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Select College *</label>
                    <SearchableSelect
                      options={colleges}
                      value={formData.collegeId}
                      onChange={(val) => setFormData({ ...formData, collegeId: val })}
                      placeholder="Search college..."
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">
                      Driving Licence Number *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.licenseNumber}
                      onChange={(e) => setFormData({ ...formData, licenseNumber: e.target.value })}
                      placeholder="TS-07-2020-0012345"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border uppercase font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">
                      Licence Expiry Date
                    </label>
                    <input
                      type="date"
                      value={formData.licenseExpiry}
                      onChange={(e) => setFormData({ ...formData, licenseExpiry: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">
                    Driving Licence Details (Vehicle Class, Issuing RTO) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.licenseDetails}
                    onChange={(e) => setFormData({ ...formData, licenseDetails: e.target.value })}
                    placeholder="e.g. Heavy Passenger Motor Vehicle (HPMV), RTO Hyderabad"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">Residential Address *</label>
                  <input
                    type="text"
                    required
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Full street address, locality, Hyderabad"
                    className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Experience (Years)</label>
                    <input
                      type="number"
                      min="0"
                      max="60"
                      value={formData.experienceYears}
                      onChange={(e) => setFormData({ ...formData, experienceYears: e.target.value })}
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-campus-dark mb-1">Emergency Contact</label>
                    <input
                      type="tel"
                      value={formData.emergencyContact}
                      onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                      placeholder="Emergency contact phone"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-campus-dark mb-1">
                    Relevant Driver Details (Optional)
                  </label>
                  <textarea
                    rows="2"
                    value={formData.additionalDetails}
                    onChange={(e) => setFormData({ ...formData, additionalDetails: e.target.value })}
                    placeholder="Previous institutional bus experience, preferred shift or route notes..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                  />
                </div>

                {!isGoogleMode && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-campus-dark mb-1">Password *</label>
                      <input
                        type="password"
                        required
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Min 8 chars, upper, lower, number, special"
                        className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-campus-dark mb-1">Confirm Password *</label>
                      <input
                        type="password"
                        required
                        value={formData.confirmPassword}
                        onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                        placeholder="Re-enter password"
                        className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-campus-border"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !isFormValid}
                  className="w-full py-2.5 px-4 rounded-xl bg-campus-navy hover:bg-campus-royal text-white font-semibold text-xs shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? (
                    <LoadingSpinner size="sm" color="white" inline label="Submitting Request..." />
                  ) : (
                    'Submit Driver Access Request'
                  )}
                </button>
              </form>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-campus-border text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-campus-muted hover:text-campus-navy transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
