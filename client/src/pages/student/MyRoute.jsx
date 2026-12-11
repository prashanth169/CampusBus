import React, { useState, useEffect } from 'react';
import { studentAPI, routeAPI, collegeAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import UniversalMap from '../../components/UniversalMap';
import SearchableSelect from '../../components/SearchableSelect';
import LoadingSpinner from '../../components/LoadingSpinner';
import { smartFuzzyFilter, isApproximateTextMatch } from '../../utils/fuzzySearch';
import { getOrderedRouteSequence, getDefaultTravelDirection } from '../../utils/routeSequence';
import { Clock, Search, Calendar, Navigation } from 'lucide-react';
import { Link } from 'react-router-dom';

const QUICK_SEARCH_LOCALITIES = [
  'Mehdipatnam',
  'Lakdikapool',
  'Gachibowli',
  'Punjagutta',
  'Uppal X Roads',
  'LB Nagar',
  'Dilsukhnagar',
  'Ameerpet',
  'Secunderabad',
  'Attapur',
];

export default function MyRoute() {
  const { user } = useAuth();
  const isStudentRole = user?.role === 'student';
  const [myData, setMyData] = useState(null);
  const [colleges, setColleges] = useState([]);
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [allRoutes, setAllRoutes] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [schedulePeriod, setSchedulePeriod] = useState(() =>
    new Date().getHours() >= 12 ? 'evening' : 'morning'
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    if (!loading) {
      loadRoutesForCollege(selectedCollegeId);
    }
  }, [selectedCollegeId]);

  const loadInitialData = async () => {
    try {
      const [meRes, colRes] = await Promise.all([
        studentAPI.getMyDashboard().catch(() => ({ data: { success: false } })),
        collegeAPI.getAll(),
      ]);

      if (meRes.data?.success) setMyData(meRes.data);
      if (colRes.data?.success) setColleges(colRes.data.colleges || []);

      const defaultColId = meRes.data?.college?._id || meRes.data?.student?.collegeId?._id || '';
      if (defaultColId) setSelectedCollegeId(String(defaultColId));

      const routesRes = await routeAPI.getAll(defaultColId ? { collegeId: defaultColId } : {});
      if (routesRes.data?.success) {
        setAllRoutes(routesRes.data.routes);
        if (meRes.data?.route?._id) {
          const matched = routesRes.data.routes.find((r) => r._id === meRes.data.route._id);
          setSelectedRoute(matched || routesRes.data.routes[0] || null);
        } else if (routesRes.data.routes.length > 0) {
          setSelectedRoute(routesRes.data.routes[0]);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadRoutesForCollege = async (collegeId) => {
    try {
      const routesRes = await routeAPI.getAll(collegeId ? { collegeId } : {});
      if (routesRes.data?.success) {
        setAllRoutes(routesRes.data.routes);
        setSelectedRoute(routesRes.data.routes[0] || null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const matchingRoutes = smartFuzzyFilter(allRoutes, searchQuery, [
    { name: 'busNumber', weight: 2.2 },
    { name: 'code', weight: 2 },
    { name: 'name', weight: 1.8 },
    { name: 'startingLocation', weight: 1.5 },
    { name: 'destination', weight: 1.2 },
    { name: 'collegeId.collegeName', weight: 1.2 },
    {
      name: 'stops',
      weight: 1.6,
      getFn: (r) =>
        (r.stops || []).flatMap((s) => {
          const st = s.stop;
          return st ? [st.name, st.area, st.address, st.landmark] : [];
        }),
    },
  ]);

  if (loading) {
    return <LoadingSpinner fullScreen size="lg" label="Loading route details..." />;
  }

  const assignedStop = myData?.assignedStop;
  const myBus = myData?.bus;
  const scheduleDirection = schedulePeriod === 'evening' ? 'college_to_stops' : 'stops_to_college';
  const orderedSelected = selectedRoute
    ? getOrderedRouteSequence(selectedRoute, scheduleDirection, selectedRoute.collegeId)
    : null;

  return (
    <div className="space-y-5">
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-campus-border shadow-soft flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-campus-royal text-[11px] font-bold mb-1.5">
            <Calendar className="w-3 h-3" />
            Multi-College Bus Routes • Academic Year 2026–27
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-campus-navy">
            College Bus Routes & Stop Search
          </h1>
          <p className="text-xs text-campus-muted mt-0.5">
            Filter by college and search by bus number, starting point, stop name, or locality.
          </p>
        </div>

        {myBus && (
          <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-3 bg-slate-50 px-4 py-2.5 rounded-xl border border-campus-border">
            <div className="text-xs">
              <span className="text-campus-muted block text-[11px]">Your Assigned Bus</span>
              <span className="font-bold text-campus-navy">{myBus.busNumber}</span>
              {assignedStop && <span className="text-campus-teal ml-1.5 font-semibold">• {assignedStop.name}</span>}
            </div>
            <Link
              to="/student/tracking"
              className="px-3 py-1.5 rounded-lg bg-campus-royal text-white text-xs font-bold flex items-center gap-1 shrink-0"
            >
              <Navigation className="w-3.5 h-3.5" />
              Track Live
            </Link>
          </div>
        )}
      </div>

      {/* College Filter + Search Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            {isStudentRole ? (
              <div className="px-3.5 py-2.5 text-xs rounded-xl border border-campus-border bg-slate-50 font-semibold text-campus-navy truncate">
                {user?.collegeName || myData?.college?.collegeName || 'Your College'}
              </div>
            ) : (
              <SearchableSelect
                options={colleges}
                value={selectedCollegeId}
                onChange={setSelectedCollegeId}
                allowClear
                clearLabel="All Colleges"
                placeholder="All Colleges"
                searchPlaceholder="Search college..."
              />
            )}
          </div>
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search stop (e.g. Mehdipatnam), bus number (BUS 14, 15A), or area..."
              className="w-full pl-10 pr-20 py-2.5 text-xs sm:text-sm rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-campus-royal hover:underline px-2 py-1"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-campus-muted mr-1">Popular Stops:</span>
            {QUICK_SEARCH_LOCALITIES.map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setSearchQuery(loc)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  searchQuery.toLowerCase() === loc.toLowerCase()
                    ? 'bg-campus-navy text-white border-campus-navy'
                    : 'bg-slate-50 text-campus-dark border-campus-border hover:bg-blue-50 hover:border-campus-royal'
                }`}
              >
                {loc}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSchedulePeriod('morning')}
              className={`px-3 py-1 rounded-lg transition ${
                schedulePeriod === 'morning'
                  ? 'bg-white text-campus-navy shadow-xs font-bold'
                  : 'text-campus-muted'
              }`}
            >
              Morning Schedule
            </button>
            <button
              type="button"
              onClick={() => setSchedulePeriod('evening')}
              className={`px-3 py-1 rounded-lg transition ${
                schedulePeriod === 'evening'
                  ? 'bg-white text-campus-navy shadow-xs font-bold'
                  : 'text-campus-muted'
              }`}
            >
              Evening Schedule
            </button>
          </div>
        </div>
      </div>

      {selectedRoute && orderedSelected && (
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-campus-border shadow-soft space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3.5 h-3.5 rounded-full shrink-0"
                style={{ backgroundColor: selectedRoute.color || '#2563EB' }}
              ></span>
              <div>
                <h2 className="text-sm font-bold text-campus-navy">
                  {selectedRoute.name}
                  {selectedRoute.collegeId?.collegeName && (
                    <span className="ml-2 text-xs font-semibold text-campus-teal">
                      ({selectedRoute.collegeId.collegeName})
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-campus-muted">
                  Morning Pickup: <strong>{selectedRoute.morningPickupTime}</strong> • Evening Departure:{' '}
                  <strong>{selectedRoute.eveningDepartureTime}</strong> • {selectedRoute.distanceKm} km road distance •{' '}
                  <strong>{orderedSelected.startingLocation} → {orderedSelected.destination}</strong>
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 text-campus-navy self-start sm:self-center">
              {orderedSelected.stops.length} Official Stops
            </span>
          </div>

          <UniversalMap
            stops={orderedSelected.stops}
            roadGeometry={orderedSelected.roadGeometry}
            routeColor={selectedRoute.color || '#2563EB'}
            routingStatus={selectedRoute.routingStatus || 'ok'}
            routingError={selectedRoute.routingError || ''}
            busNumber={selectedRoute.busNumber || selectedRoute.code || 'BUS'}
            highlightStopName={searchQuery.trim() || assignedStop?.name || ''}
            contextKey={`${selectedRoute._id}:${schedulePeriod}`}
            height="380px"
          />
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-bold text-campus-navy">
            {searchQuery.trim()
              ? `Routes Matching "${searchQuery.trim()}" (${matchingRoutes.length})`
              : `College Bus Routes (${matchingRoutes.length})`}
          </h2>
        </div>

        {matchingRoutes.length === 0 ? (
          <div className="bg-white p-10 rounded-2xl border border-campus-border text-center text-xs text-campus-muted">
            No bus routes matched your filter. Try selecting another college or clearing the search term.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {matchingRoutes.map((route) => {
              const isSelected = selectedRoute?._id === route._id;
              const orderedCard = getOrderedRouteSequence(route, scheduleDirection, route.collegeId);
              return (
                <div
                  key={route._id}
                  onClick={() => setSelectedRoute(route)}
                  className={`bg-white p-4 sm:p-5 rounded-2xl border transition cursor-pointer shadow-soft ${
                    isSelected ? 'border-campus-royal ring-2 ring-campus-royal/15' : 'border-campus-border hover:border-slate-300'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-campus-border">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="px-2.5 py-1 rounded-lg text-white text-xs font-bold shrink-0"
                        style={{ backgroundColor: route.color || '#2563EB' }}
                      >
                        {route.busNumber || route.code}
                      </span>
                      <div>
                        <h3 className="font-bold text-sm text-campus-navy">{route.name}</h3>
                        <p className="text-[11px] text-campus-muted">
                          {route.collegeId?.collegeName && (
                            <span className="text-campus-teal font-semibold mr-2">{route.collegeId.collegeName} •</span>
                          )}
                          Start: <strong>{orderedCard.startingLocation}</strong> → Destination: <strong>{orderedCard.destination}</strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Morning: {route.morningPickupTime}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-campus-royal border border-blue-200 font-semibold flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Evening: {route.eveningDepartureTime}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3">
                    <div className="text-[11px] font-semibold text-campus-muted mb-2">
                      Complete Stop Sequence ({orderedCard.stops.length} stops •{' '}
                      {scheduleDirection === 'college_to_stops' ? 'College → End Stop' : 'Stops → College'}):
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {orderedCard.stops.map((s, idx) => {
                        const stName = s.stop?.name || '';
                        const stArea = s.stop?.area || '';
                        const isSearchHit =
                          searchQuery.trim() &&
                          (isApproximateTextMatch(stName, searchQuery) ||
                            isApproximateTextMatch(stArea, searchQuery));
                        const isMyStop = assignedStop && s.stop?._id === assignedStop._id;

                        return (
                          <React.Fragment key={idx}>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border ${
                                isSearchHit
                                  ? 'bg-amber-100 text-amber-900 border-amber-400 font-bold'
                                  : isMyStop
                                  ? 'bg-campus-royal text-white border-campus-royal font-bold'
                                  : 'bg-slate-50 text-campus-dark border-campus-border'
                              }`}
                            >
                              <span className="opacity-65">{s.order || idx + 1}.</span>
                              {stName}
                            </span>
                            {idx < orderedCard.stops.length - 1 && (
                              <span className="text-slate-400 text-[10px]">→</span>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
