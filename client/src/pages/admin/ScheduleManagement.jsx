import React, { useState, useEffect, useMemo } from 'react';
import { scheduleAPI, routeAPI, busAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { CircularTimeField, parseTimeToParts, partsToMinutes, partsToFormatted } from '../../components/CircularTimePicker';
import { getOrderedRouteSequence } from '../../utils/routeSequence';
import {
  Clock,
  Save,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Bus,
  Compass,
  Sparkles,
  Plus,
} from 'lucide-react';

export default function ScheduleManagement() {
  const { user, isSuperAdmin } = useAuth();
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState(user?.collegeId || '');

  const [routes, setRoutes] = useState([]);
  const [buses, setBuses] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);

  const [editingId, setEditingId] = useState(null);
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [selectedBusId, setSelectedBusId] = useState('');
  const [tripPeriod, setTripPeriod] = useState('morning');
  const [direction, setDirection] = useState('stops_to_college');
  const [departureMinutes, setDepartureMinutes] = useState(420); // 7:00 AM
  const [stopTimings, setStopTimings] = useState([]);

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isSuperAdmin) {
      collegeAPI.getAll().then((res) => {
        if (res.data?.success) {
          const list = res.data.colleges || [];
          setColleges(list);
          if (!selectedCollegeId && list.length > 0) {
            setSelectedCollegeId(list[0]._id);
          }
        }
      });
    } else if (user?.collegeId) {
      setSelectedCollegeId(String(user.collegeId));
    }
  }, [isSuperAdmin, user?.collegeId]);

  useEffect(() => {
    if (selectedCollegeId || !isSuperAdmin) {
      loadCollegeData();
    }
  }, [selectedCollegeId]);

  const loadCollegeData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = isSuperAdmin && selectedCollegeId ? { collegeId: selectedCollegeId } : {};
      const [rRes, bRes, sRes] = await Promise.all([
        routeAPI.getAll(params),
        busAPI.getAll(params),
        scheduleAPI.getAll(params),
      ]);
      const rList = rRes.data?.routes || [];
      setRoutes(rList);
      setBuses(bRes.data?.buses || []);
      setSchedules(sRes.data?.schedules || []);
      if (rList.length > 0 && !rList.some((r) => String(r._id) === String(selectedRouteId))) {
        setSelectedRouteId(rList[0]._id);
      }
    } catch (e) {
      setErrorMsg(e.response?.data?.message || 'Failed to load schedules.');
    } finally {
      setLoading(false);
    }
  };

  const selectedRoute = useMemo(
    () => routes.find((r) => String(r._id) === String(selectedRouteId)) || null,
    [routes, selectedRouteId]
  );

  const selectedCollege = useMemo(
    () => colleges.find((c) => String(c._id) === String(selectedCollegeId)) || selectedRoute?.collegeId || null,
    [colleges, selectedCollegeId, selectedRoute]
  );

  const orderedRoute = useMemo(
    () => getOrderedRouteSequence(selectedRoute, direction, selectedCollege),
    [selectedRoute, direction, selectedCollege]
  );

  const busesForRoute = useMemo(() => {
    if (!selectedRouteId) return buses;
    const matched = buses.filter((b) => String(b.assignedRoute?._id || b.assignedRoute) === String(selectedRouteId));
    return matched.length > 0 ? matched : buses;
  }, [buses, selectedRouteId]);

  // Populate stop timings when selecting route/direction/period unless actively loading an edit record
  useEffect(() => {
    if (!selectedRoute || editingId) return;
    const defaultDepStr =
      tripPeriod === 'evening'
        ? selectedRoute.eveningDepartureTime || '4:35 PM'
        : selectedRoute.morningPickupTime || '7:45 AM';
    const depMins = partsToMinutes(parseTimeToParts(defaultDepStr));
    setDepartureMinutes(depMins);

    const stops = orderedRoute.stops || [];
    let runningMins = depMins;
    const legDurs = orderedRoute.legDurations || [];
    const built = stops.map((s, idx) => {
      if (idx > 0) {
        const legDur = Number(legDurs[idx - 1]);
        runningMins += Number.isFinite(legDur) && legDur > 0 ? legDur : 5;
      }
      const clamped = Math.min(1439, runningMins);
      return {
        stop: s.stop?._id || s.stop,
        stopName: s.stop?.name || `Stop ${idx + 1}`,
        order: idx + 1,
        arrivalMinutes: clamped,
        arrivalTimeFormatted: partsToFormatted(parseTimeToParts(clamped)),
      };
    });
    setStopTimings(built);
  }, [selectedRouteId, direction, tripPeriod, editingId]);

  const handleLoadScheduleForEdit = (sch) => {
    setErrorMsg('');
    setStatusMsg('');
    setEditingId(sch._id);
    setSelectedRouteId(sch.route?._id || sch.route);
    setSelectedBusId(sch.bus?._id || sch.bus || '');
    setTripPeriod(sch.tripPeriod);
    setDirection(sch.direction);
    setDepartureMinutes(sch.departureMinutes);

    const targetRouteObj = routes.find((r) => String(r._id) === String(sch.route?._id || sch.route));
    const seq = getOrderedRouteSequence(targetRouteObj, sch.direction, selectedCollege);
    const savedMap = new Map(
      (sch.stopTimings || []).map((st) => [String(st.stop?._id || st.stop), st])
    );

    const mergedStops = (seq.stops || []).map((s, idx) => {
      const sid = String(s.stop?._id || s.stop);
      const saved = savedMap.get(sid);
      const mins = saved ? saved.arrivalMinutes : Math.min(1439, sch.departureMinutes + idx * 5);
      return {
        stop: sid,
        stopName: s.stop?.name || saved?.stopName || `Stop ${idx + 1}`,
        order: idx + 1,
        arrivalMinutes: mins,
        arrivalTimeFormatted: partsToFormatted(parseTimeToParts(mins)),
      };
    });
    setStopTimings(mergedStops);
  };

  const handleResetNew = () => {
    setEditingId(null);
    setStatusMsg('');
    setErrorMsg('');
  };

  const handleCascadeIntervals = (intervalMin = 5) => {
    let running = departureMinutes;
    const legDurs = orderedRoute.legDurations || [];
    setStopTimings((prev) =>
      prev.map((st, idx) => {
        if (idx > 0) {
          const d = Number(legDurs[idx - 1]);
          running += Number.isFinite(d) && d > 0 ? d : intervalMin;
        }
        const clamped = Math.min(1439, running);
        return {
          ...st,
          arrivalMinutes: clamped,
          arrivalTimeFormatted: partsToFormatted(parseTimeToParts(clamped)),
        };
      })
    );
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    if (!selectedRouteId) {
      setErrorMsg('Please select a route.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const payload = {
        collegeId: selectedCollegeId || user?.collegeId,
        routeId: selectedRouteId,
        busId: selectedBusId || null,
        tripPeriod,
        direction,
        departureMinutes,
        departureTimeFormatted: partsToFormatted(parseTimeToParts(departureMinutes)),
        stopTimings,
      };

      const res = editingId
        ? await scheduleAPI.update(editingId, payload)
        : await scheduleAPI.create(payload);

      if (res.data?.success) {
        setStatusMsg(res.data.message || 'Schedule saved successfully.');
        setEditingId(null);
        await loadCollegeData();
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Error saving schedule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSchedule = async (id) => {
    if (!window.confirm('Delete this saved bus schedule?')) return;
    try {
      await scheduleAPI.delete(id);
      if (editingId === id) setEditingId(null);
      setStatusMsg('Schedule deleted.');
      await loadCollegeData();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Error deleting schedule.');
    }
  };

  if (loading && routes.length === 0) {
    return <LoadingSpinner fullScreen size="lg" label="Loading bus schedules..." />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy flex items-center gap-2">
            <Clock className="w-5 h-5 text-campus-royal" />
            Default Bus Schedules &amp; Stop Timings (IST)
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Use the circular analog clock picker to configure College → End Stop and End Stop → College departure and stop arrival times.
          </p>
        </div>

        {isSuperAdmin && (
          <div className="w-full sm:w-64">
            <SearchableSelect
              options={colleges}
              value={selectedCollegeId}
              onChange={(val) => {
                setSelectedCollegeId(val);
                setEditingId(null);
              }}
              placeholder="Select College..."
            />
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Schedule Builder */}
        <form
          onSubmit={handleSaveSchedule}
          className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-campus-border">
            <h2 className="text-sm font-bold text-campus-navy">
              {editingId ? 'Edit Existing Bus Schedule' : 'Create / Set Default Bus Schedule'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={handleResetNew}
                className="text-xs font-semibold text-campus-royal hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                New Schedule
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">Route</label>
              <SearchableSelect
                options={routes}
                value={selectedRouteId}
                disabled={Boolean(editingId)}
                onChange={(val) => setSelectedRouteId(val)}
                getOptionValue={(r) => r._id}
                getOptionLabel={(r) => `${r.busNumber || r.code} – ${r.name}`}
                getOptionSubLabel={(r) => r.startingLocation}
                placeholder="Select route..."
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">
                Bus (Optional Override)
              </label>
              <select
                disabled={Boolean(editingId)}
                value={selectedBusId}
                onChange={(e) => setSelectedBusId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-campus-border bg-white disabled:bg-slate-100"
              >
                <option value="">All Buses on Route (Route Default)</option>
                {busesForRoute.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.busNumber} ({b.registrationNumber})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">Trip Period</label>
              <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                {[
                  { id: 'morning', label: 'Morning' },
                  { id: 'evening', label: 'Evening' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={Boolean(editingId)}
                    onClick={() => {
                      setTripPeriod(p.id);
                      setDirection(p.id === 'evening' ? 'college_to_stops' : 'stops_to_college');
                    }}
                    className={`py-1.5 rounded-lg transition ${
                      tripPeriod === p.id ? 'bg-white text-campus-navy shadow-xs font-bold' : 'text-campus-muted'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-campus-dark mb-1">Direction</label>
              <select
                disabled={Boolean(editingId)}
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-campus-border bg-white disabled:bg-slate-100"
              >
                <option value="stops_to_college">End Stop → College</option>
                <option value="college_to_stops">College → End Stop</option>
              </select>
            </div>

            <CircularTimeField
              label="Departure Time (Clock)"
              title="Set Departure Time"
              value={departureMinutes}
              onChange={({ minutes }) => setDepartureMinutes(minutes)}
            />
          </div>

          {/* Individual Stop Timings Table */}
          <div className="space-y-2.5 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-campus-navy">
                Stop Arrival Timings ({stopTimings.length} Stops •{' '}
                {direction === 'college_to_stops' ? 'College → End Stop' : 'End Stop → College'})
              </span>
              <button
                type="button"
                onClick={() => handleCascadeIntervals(5)}
                className="px-2.5 py-1 rounded-lg bg-blue-50 text-campus-royal hover:bg-blue-100 text-[11px] font-semibold flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Auto-Fill From Departure
              </button>
            </div>

            <div className="border border-campus-border rounded-xl divide-y divide-campus-border max-h-80 overflow-y-auto bg-slate-50/40">
              {stopTimings.length === 0 ? (
                <p className="p-6 text-center text-xs text-campus-muted">
                  Select a route with stops to configure per-stop arrival times.
                </p>
              ) : (
                stopTimings.map((st, idx) => (
                  <div
                    key={`${st.stop}_${st.order}`}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-campus-navy text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {st.order}
                      </span>
                      <span className="text-xs font-semibold text-campus-dark truncate">
                        {st.stopName}
                      </span>
                    </div>

                    <div className="w-40 shrink-0">
                      <CircularTimeField
                        compact
                        title={`Arrival @ ${st.stopName}`}
                        value={st.arrivalMinutes}
                        onChange={({ minutes, formatted }) => {
                          setStopTimings((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, arrivalMinutes: minutes, arrivalTimeFormatted: formatted }
                                : item
                            )
                          );
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || !selectedRouteId}
            className="w-full py-2.5 px-4 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {saving ? (
              <LoadingSpinner size="xs" color="white" inline label="Saving Schedule..." />
            ) : (
              <>
                <Save className="w-4 h-4" />
                {editingId ? 'Update Schedule Timings' : 'Save Default Bus Schedule'}
              </>
            )}
          </button>
        </form>

        {/* Saved Schedules Registry */}
        <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col">
          <h2 className="text-sm font-bold text-campus-navy mb-3 flex items-center justify-between">
            <span>Configured Schedules ({schedules.length})</span>
            <span className="text-[11px] font-normal text-campus-muted">Asia/Kolkata</span>
          </h2>

          <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[540px] pr-1">
            {schedules.length === 0 ? (
              <div className="p-8 text-center text-xs text-campus-muted bg-slate-50 rounded-xl border border-campus-border">
                No custom schedules saved yet. Select a route on the left and set clock timings to store in MongoDB.
              </div>
            ) : (
              schedules.map((sch) => (
                <div
                  key={sch._id}
                  className={`p-3.5 rounded-xl border text-xs transition ${
                    editingId === sch._id
                      ? 'border-campus-royal bg-blue-50/40'
                      : 'border-campus-border bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-campus-navy flex items-center gap-1.5">
                        <Bus className="w-3.5 h-3.5 text-campus-royal shrink-0" />
                        <span className="truncate">
                          {sch.bus?.busNumber
                            ? `${sch.bus.busNumber} (${sch.route?.code || ''})`
                            : `${sch.route?.busNumber || sch.route?.code || 'Route'} Default`}
                        </span>
                      </div>
                      <p className="text-[11px] text-campus-muted truncate mt-0.5">
                        {sch.route?.name}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-campus-navy text-white font-mono font-bold text-[11px] shrink-0">
                      {sch.departureTimeFormatted}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-campus-border/60 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-campus-dark font-semibold capitalize">
                        {sch.tripPeriod}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-teal-50 text-campus-teal font-semibold flex items-center gap-1">
                        <Compass className="w-3 h-3" />
                        {sch.direction === 'college_to_stops' ? 'College → Stops' : 'Stops → College'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleLoadScheduleForEdit(sch)}
                        className="p-1.5 rounded-lg border border-campus-border hover:bg-blue-50 text-campus-royal"
                        title="Edit Schedule"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSchedule(sch._id)}
                        className="p-1.5 rounded-lg border border-campus-border hover:bg-rose-50 text-rose-600"
                        title="Delete Schedule"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
