import React, { useState, useEffect } from 'react';
import { driverAPI } from '../../services/api';
import UniversalMap from '../../components/UniversalMap';
import LoadingSpinner from '../../components/LoadingSpinner';
import { getOrderedRouteSequence, getDefaultTravelDirection } from '../../utils/routeSequence';
import { Compass, MapPin, Users, Bus } from 'lucide-react';

export default function AssignedRoute() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewDirection, setViewDirection] = useState(() => getDefaultTravelDirection(null));

  useEffect(() => {
    const load = async () => {
      try {
        const res = await driverAPI.getMyDashboard();
        if (res.data.success) {
          setData(res.data);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <LoadingSpinner size="lg" text="Loading assigned route..." />
      </div>
    );
  }

  const route = data?.route;
  const bus = data?.bus;
  const orderedRoute = getOrderedRouteSequence(route, viewDirection, data?.college);
  const stops = orderedRoute.stops;
  const students = data?.students || [];

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-md bg-blue-50 text-campus-royal text-xs font-bold mb-2">
            Code: {route?.code || 'R-101'}
          </span>
          <h1 className="text-xl font-bold text-campus-navy">{route?.name || 'Assigned Transit Route'}</h1>
          <p className="text-xs text-campus-muted mt-1">{route?.description}</p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="bg-slate-50 px-3.5 py-2 rounded-xl border border-campus-border text-center">
            <span className="text-campus-muted block">Stops Count</span>
            <span className="font-bold text-campus-navy text-sm">{stops.length} Stops</span>
          </div>
          <div className="bg-slate-50 px-3.5 py-2 rounded-xl border border-campus-border text-center">
            <span className="text-campus-muted block">Passengers</span>
            <span className="font-bold text-campus-navy text-sm">{students.length} Students</span>
          </div>
        </div>
      </div>

      {/* Map */}
      <div className="bg-white p-5 rounded-2xl border border-campus-border shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-campus-navy">Assigned Route Path & Waypoints</h2>
          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setViewDirection('stops_to_college')}
              className={`px-2.5 py-1 rounded-lg transition ${
                viewDirection === 'stops_to_college'
                  ? 'bg-white text-campus-navy shadow-xs font-bold'
                  : 'text-campus-muted'
              }`}
            >
              Stops → College
            </button>
            <button
              type="button"
              onClick={() => setViewDirection('college_to_stops')}
              className={`px-2.5 py-1 rounded-lg transition ${
                viewDirection === 'college_to_stops'
                  ? 'bg-white text-campus-navy shadow-xs font-bold'
                  : 'text-campus-muted'
              }`}
            >
              College → Stops
            </button>
          </div>
        </div>
        <UniversalMap
          stops={stops}
          roadGeometry={orderedRoute.roadGeometry || []}
          routeColor={route?.color || '#2563EB'}
          routingStatus={route?.routingStatus || 'ok'}
          routingError={route?.routingError || ''}
          busLocation={bus?.status === 'on_trip' ? bus?.currentLocation : null}
          busNumber={bus?.busNumber}
          contextKey={`${route?._id || 'drv_route'}:${viewDirection}`}
          height="400px"
        />
      </div>

      {/* Stops breakdown */}
      <div className="bg-white rounded-2xl border border-campus-border shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-campus-border">
          <h2 className="text-sm font-bold text-campus-navy">Scheduled Stop Waypoints</h2>
        </div>
        <div className="divide-y divide-campus-border">
          {stops.map((s, idx) => {
            const stopObj = s.stop || s;
            const studentsAtThisStop = students.filter(
              (st) => st.assignedStop?._id === stopObj._id
            );

            return (
              <div key={idx} className="p-4 sm:p-5 hover:bg-slate-50/50 transition">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-campus-navy text-white flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                      {idx + 1}
                    </div>
                    <div>
                      <h3 className="font-bold text-sm text-campus-dark">{stopObj.name}</h3>
                      <p className="text-xs text-campus-muted mt-0.5">
                        {stopObj.address || 'Standard Scheduled Stop'}
                        {stopObj.landmark ? ` • Landmark: ${stopObj.landmark}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs pl-10 sm:pl-0">
                    <span className="font-mono text-slate-400 text-[11px]">
                      {stopObj.latitude?.toFixed(4)}, {stopObj.longitude?.toFixed(4)}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-campus-teal border border-teal-200 font-bold">
                      {studentsAtThisStop.length} Passengers Boarding
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
