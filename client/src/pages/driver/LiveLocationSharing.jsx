import React, { useState, useEffect, useRef } from 'react';
import { driverAPI, tripAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import UniversalMap from '../../components/UniversalMap';
import {
  Radio,
  Play,
  Square,
  Clock,
  ShieldAlert,
  Navigation,
  AlertTriangle,
  WifiOff,
  CheckCircle2,
} from 'lucide-react';

export default function LiveLocationSharing() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tripType, setTripType] = useState('morning_pickup');
  const [startingTrip, setStartingTrip] = useState(false);

  const [isSharing, setIsSharing] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [currentCoords, setCurrentCoords] = useState(null);
  const [lastEmittedTime, setLastEmittedTime] = useState(null);

  // Modals
  const [showDelayModal, setShowDelayModal] = useState(false);
  const [delayMinutes, setDelayMinutes] = useState('15');
  const [delayReason, setDelayReason] = useState('Heavy traffic congestion on Hyderabad route');
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [notifySms, setNotifySms] = useState(false);

  const [showEmergencyModal, setShowEmergencyModal] = useState(false);
  const [emergencyMessage, setEmergencyMessage] = useState('Vehicle breakdown / urgent assistance required');

  const watchIdRef = useRef(null);
  const intervalRef = useRef(null);
  const latestPosRef = useRef(null);
  const activeTripRef = useRef(null);
  const busRef = useRef(null);

  useEffect(() => {
    fetchData();
    return () => {
      stopGpsWatch();
    };
  }, []);

  const fetchData = async () => {
    try {
      const res = await driverAPI.getMyDashboard();
      if (res.data.success) {
        setData(res.data);
        activeTripRef.current = res.data.activeTrip;
        busRef.current = res.data.bus;

        const loc = res.data.bus?.currentLocation;
        if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
          setCurrentCoords(loc);
          setLastEmittedTime(loc.updatedAt ? new Date(loc.updatedAt) : null);
        }

        // Automatically start GPS tracking if a trip is active
        if (res.data.activeTrip && !watchIdRef.current) {
          startGpsWatch(res.data.activeTrip, res.data.bus);
        }
      }
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  };

  const emitLocation = (tripObj, busObj, lat, lng, spd = 0, hdg = 0, accuracy = 10) => {
    const socket = getSocket();
    if (!tripObj?._id || !busObj?._id) return;

    const payload = {
      tripId: tripObj._id,
      busId: busObj._id,
      latitude: lat,
      longitude: lng,
      speed: spd,
      heading: hdg,
      accuracy,
      timestamp: new Date(),
    };

    socket.emit('driver_location_update', payload);
    setCurrentCoords({ latitude: lat, longitude: lng, speed: spd, heading: hdg, updatedAt: new Date() });
    setLastEmittedTime(new Date());
    setGpsError('');
  };

  const startGpsWatch = (tripObj = activeTripRef.current, busObj = busRef.current) => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by this browser.');
      return;
    }
    if (!tripObj?._id) return;

    stopGpsWatch();
    setGpsError('');
    setIsSharing(true);

    const handlePosition = (pos) => {
      const { latitude, longitude, speed, heading, accuracy } = pos.coords;
      const kmh = speed ? Math.round(speed * 3.6) : 0;
      const deg = heading || 0;
      latestPosRef.current = { latitude, longitude, kmh, deg, accuracy };
      emitLocation(tripObj, busObj, latitude, longitude, kmh, deg, accuracy || 10);
    };

    const handleError = (err) => {
      console.error('GPS Watch error:', err);
      if (err.code === 1) {
        setGpsError('GPS permission denied. Please allow location access in your browser settings to broadcast live bus position.');
      } else if (err.code === 2) {
        setGpsError('GPS signal currently unavailable. Ensure device location/GPS is turned on.');
      } else {
        setGpsError(`GPS timeout or error: ${err.message}`);
      }
      setIsSharing(false);
    };

    const id = navigator.geolocation.watchPosition(handlePosition, handleError, {
      enableHighAccuracy: true,
      maximumAge: 3000,
      timeout: 15000,
    });
    watchIdRef.current = id;

    // Periodic 7-second heartbeat update while trip is active
    intervalRef.current = setInterval(() => {
      navigator.geolocation.getCurrentPosition(handlePosition, () => {}, {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 8000,
      });
    }, 7000);
  };

  const stopGpsWatch = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsSharing(false);
  };

  const handleStartTrip = async () => {
    if (!data?.bus?._id) {
      alert('No bus is currently assigned to your driver account.');
      return;
    }
    setStartingTrip(true);
    try {
      const res = await tripAPI.start({
        busId: data.bus._id,
        tripType,
      });
      if (res.data.success) {
        await fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Error starting trip.');
    } finally {
      setStartingTrip(false);
    }
  };

  const handleCompleteTrip = async () => {
    if (!data?.activeTrip?._id) return;
    if (!window.confirm('End this trip and stop live GPS sharing?')) return;
    stopGpsWatch();
    try {
      await tripAPI.complete(data.activeTrip._id);
      setCurrentCoords(null);
      await fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error completing trip.');
    }
  };

  const handleReportDelay = async (e) => {
    e.preventDefault();
    if (!data?.activeTrip?._id) return;
    try {
      await tripAPI.reportDelay(data.activeTrip._id, {
        delayMinutes: Number(delayMinutes),
        reason: delayReason,
        notifyViaEmail: notifyEmail,
        notifyViaSms: notifySms,
      });
      setShowDelayModal(false);
      alert('Delay broadcasted to students and transport admin.');
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error reporting delay.');
    }
  };

  const handleReportEmergency = async () => {
    if (!data?.activeTrip?._id) return;
    try {
      await tripAPI.reportEmergency(data.activeTrip._id, {
        message: emergencyMessage,
      });
      setShowEmergencyModal(false);
      alert('Emergency SOS dispatched to VCE Transport Admin.');
      fetchData();
    } catch (err) {
      alert(err.response?.data?.message || 'Error sending emergency alert.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-campus-royal border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  const activeTrip = data?.activeTrip;
  const bus = data?.bus;
  const route = data?.route;
  const stops = route?.stops || [];

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-campus-royal text-[11px] font-bold mb-1">
            <Radio className="w-3.5 h-3.5" />
            Driver Real-Time GPS Broadcast ({data?.college?.collegeName || 'Campus Bus Mate'})
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy">
            {bus?.busNumber || 'No Bus Assigned'} • {route?.name || 'Assigned Route'}
          </h1>
          <p className="text-xs text-campus-muted">
            Trip Status:{' '}
            <strong className="text-campus-dark">
              {activeTrip ? `Active (${activeTrip.tripType?.replace('_', ' ')})` : 'Idle — Ready to Start'}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {activeTrip ? (
            <>
              <button
                onClick={() => setShowDelayModal(true)}
                className="flex-1 md:flex-none px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Clock className="w-4 h-4" />
                Report Delay
              </button>

              <button
                onClick={() => setShowEmergencyModal(true)}
                className="flex-1 md:flex-none px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <ShieldAlert className="w-4 h-4" />
                SOS Alert
              </button>

              <button
                onClick={handleCompleteTrip}
                className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Square className="w-4 h-4" />
                End Trip & Stop GPS
              </button>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
              <select
                value={tripType}
                onChange={(e) => setTripType(e.target.value)}
                className="px-3 py-2.5 rounded-xl border border-campus-border text-xs font-semibold bg-slate-50"
              >
                <option value="morning_pickup">Morning Pickup ({route?.morningPickupTime || '8:00 AM'})</option>
                <option value="evening_drop">Evening Return ({route?.eveningDepartureTime || '4:35 PM'})</option>
              </select>
              <button
                onClick={handleStartTrip}
                disabled={startingTrip || !bus}
                className="px-5 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                {startingTrip ? 'Starting Trip...' : 'Start Trip & Auto-Share GPS'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* GPS Status Card */}
      {activeTrip && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isSharing ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
              }`}
            >
              {isSharing ? <Navigation className="w-5 h-5 animate-pulse" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-campus-navy">
                {isSharing
                  ? 'Live Device GPS Broadcasting (Every 7s)'
                  : 'GPS Signal Paused / Permission Needed'}
              </h2>
              <p className="text-[11px] text-campus-muted mt-0.5">
                {gpsError ? (
                  <span className="text-rose-600 font-semibold">{gpsError}</span>
                ) : currentCoords ? (
                  <span>
                    Current: {currentCoords.latitude?.toFixed(5)}, {currentCoords.longitude?.toFixed(5)} • Speed:{' '}
                    {Math.round(currentCoords.speed || 0)} km/h
                  </span>
                ) : (
                  'Waiting for device GPS fix from browser Geolocation API...'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs">
            <div>
              <span className="text-[11px] text-campus-muted block">Last GPS Sync</span>
              <span className="font-mono font-bold text-campus-dark">
                {lastEmittedTime ? lastEmittedTime.toLocaleTimeString() : 'Waiting...'}
              </span>
            </div>
            {!isSharing && (
              <button
                onClick={() => startGpsWatch()}
                className="px-4 py-2 rounded-xl bg-campus-royal text-white text-xs font-bold"
              >
                Enable GPS
              </button>
            )}
          </div>
        </div>
      )}

      {/* Hyderabad Road Map */}
      <UniversalMap
        busLocation={activeTrip && currentCoords ? currentCoords : null}
        stops={stops}
        roadGeometry={route?.roadGeometry || []}
        routeColor={route?.color || '#2563EB'}
        routingStatus={route?.routingStatus || 'ok'}
        routingError={route?.routingError || ''}
        busNumber={bus?.busNumber || 'VCE'}
        nextStopName={activeTrip?.nextStop?.name}
        height="440px"
      />

      {/* Report Delay Modal */}
      {showDelayModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-campus-border">
            <div className="flex items-center gap-2 text-amber-600 mb-2 font-bold text-sm">
              <Clock className="w-5 h-5" />
              Report Transit Delay
            </div>
            <p className="text-xs text-campus-muted mb-4">
              Dispatches delay alert to students assigned to {bus?.busNumber}.
            </p>

            <form onSubmit={handleReportDelay} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">
                  Expected Delay (Minutes)
                </label>
                <input
                  type="number"
                  min="5"
                  max="120"
                  required
                  value={delayMinutes}
                  onChange={(e) => setDelayMinutes(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">Reason for Delay</label>
                <textarea
                  rows="3"
                  required
                  value={delayReason}
                  onChange={(e) => setDelayReason(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                ></textarea>
              </div>

              <div className="space-y-2 pt-2 border-t border-campus-border text-xs">
                <label className="flex items-center gap-2 text-campus-dark cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyEmail}
                    onChange={(e) => setNotifyEmail(e.target.checked)}
                    className="rounded text-campus-royal"
                  />
                  <span>Send Email Notification (Nodemailer)</span>
                </label>
                <label className="flex items-center gap-2 text-campus-dark cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifySms}
                    onChange={(e) => setNotifySms(e.target.checked)}
                    className="rounded text-campus-royal"
                  />
                  <span>Send SMS Notification (MSG91)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowDelayModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
                >
                  Broadcast Delay
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Emergency SOS Modal */}
      {showEmergencyModal && (
        <div className="fixed inset-0 bg-rose-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-elevated border border-rose-200">
            <div className="flex items-center gap-2 text-rose-600 mb-2 font-bold text-base">
              <ShieldAlert className="w-6 h-6" />
              CONFIRM EMERGENCY / SOS BROADCAST
            </div>
            <p className="text-xs text-rose-700 bg-rose-50 p-3 rounded-xl border border-rose-200 mb-4 font-medium">
              Immediately triggers an urgent alert on the VCE Transport Admin dashboard and sends SMS/email alerts.
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-campus-dark mb-1">
                  Emergency Nature / Message
                </label>
                <input
                  type="text"
                  value={emergencyMessage}
                  onChange={(e) => setEmergencyMessage(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowEmergencyModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReportEmergency}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-card"
                >
                  CONFIRM & DISPATCH SOS
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
