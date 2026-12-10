import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Maximize2, Minimize2, Crosshair } from 'lucide-react';

const HYDERABAD_DEFAULT_CENTER = [17.385, 78.44];

const createBusIcon = (heading = 0, busNumber = 'BUS', color = '#2563EB') => {
  return L.divIcon({
    className: 'custom-bus-marker',
    html: `
      <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; transform: translate(-50%, -50%);">
        <div class="bus-live-marker" style="width: 44px; height: 44px; background: ${color}; border: 3px solid #FFFFFF; border-radius: 9999px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(20, 45, 78, 0.45); transform: rotate(${heading}deg); transition: transform 0.5s ease;">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="16" rx="2"/>
            <path d="M6 8h12"/>
            <path d="M6 12h12"/>
            <circle cx="7" cy="19" r="2"/>
            <circle cx="17" cy="19" r="2"/>
          </svg>
        </div>
        <div style="margin-top: 4px; background: #142D4E; color: #FFFFFF; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 9999px; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.28);">
          ${busNumber}
        </div>
      </div>
    `,
    iconSize: [44, 44],
    iconAnchor: [0, 0],
  });
};

const createStopIcon = (order = 1, state = 'upcoming', label = null) => {
  let bg = '#142D4E';
  let scale = 1;
  if (state === 'completed') bg = '#94A3B8';
  else if (state === 'next') {
    bg = '#0D9488';
    scale = 1.15;
  } else if (state === 'highlight') {
    bg = '#2563EB';
    scale = 1.2;
  } else if (state === 'destination' || state === 'college_origin') {
    bg = '#DC2626';
    scale = 1.15;
  }

  return L.divIcon({
    className: 'custom-stop-marker',
    html: `
      <div style="position: relative; transform: translate(-50%, -50%) scale(${scale}); display: flex; flex-direction: column; align-items: center;">
        <div style="min-width: 30px; height: 30px; padding: 0 6px; background: ${bg}; border: 2.5px solid #FFFFFF; border-radius: 9999px; display: flex; align-items: center; justify-content: center; color: #FFFFFF; font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,0.25);">
          ${label || order}
        </div>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [0, 0],
  });
};

export default function UniversalMap({
  busLocation = null,
  busMeta = null,
  studentLocation = null,
  studentToStopGeometry = [],
  studentTravelMode = 'walking',
  buses = [],
  routes = [],
  stops = [],
  roadGeometry = [],
  routeColor = '#2563EB',
  routingStatus = 'ok',
  routingError = '',
  busNumber = 'BUS',
  nextStopName = '',
  highlightStopName = '',
  currentStopOrder = 0,
  height = '450px',
  className = '',
  fitOnLoad = true,
  contextKey = '',
}) {
  const wrapperRef = useRef(null);
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layersRef = useRef([]);

  // Viewport persistence refs so polling/state updates NEVER override user's manual zoom or pan
  const hasFittedRef = useRef(false);
  const lastContextKeyRef = useRef('');
  const userInteractedRef = useRef(false);
  const isProgrammaticMoveRef = useRef(false);
  const lastBoundsRef = useRef(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [userMovedMap, setUserMovedMap] = useState(false);

  const derivedContextKey =
    contextKey ||
    [
      busNumber,
      routes.map((r) => r._id).join(','),
      stops.map((s) => `${s.stop?._id || s._id || s.name}:${s.order}`).join('|'),
    ].join('::');

  const hasSingleRouteError =
    routes.length === 0 &&
    stops.length >= 2 &&
    (routingStatus === 'error' || !roadGeometry || roadGeometry.length < 2);

  const failedMultiRoutes = routes.filter(
    (r) => (r.stops?.length || 0) >= 2 && (r.routingStatus === 'error' || !r.roadGeometry || r.roadGeometry.length < 2)
  );

  // Sync browser native Fullscreen state on Escape key
  useEffect(() => {
    const onFsChange = () => {
      const nativeActive = document.fullscreenElement === wrapperRef.current;
      if (!nativeActive && document.fullscreenElement === null) {
        // Only sync down if user exited native fullscreen with Escape
        setIsFullscreen((prev) => (prev ? false : prev));
      }
      setTimeout(() => mapInstanceRef.current?.invalidateSize({ pan: false }), 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Re-measure Leaflet container whenever fullscreen mode toggles without resetting zoom
  useEffect(() => {
    const t1 = setTimeout(() => mapInstanceRef.current?.invalidateSize({ pan: false }), 60);
    const t2 = setTimeout(() => mapInstanceRef.current?.invalidateSize({ pan: false }), 260);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isFullscreen]);

  // Clean unmount for map instance only
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Reset initial-fit gate strictly when the actual route/bus/direction context changes
  useEffect(() => {
    if (lastContextKeyRef.current !== derivedContextKey) {
      lastContextKeyRef.current = derivedContextKey;
      hasFittedRef.current = false;
      userInteractedRef.current = false;
      setUserMovedMap(false);
    }
  }, [derivedContextKey]);

  const toggleFullscreen = async () => {
    const nextState = !isFullscreen;
    setIsFullscreen(nextState);
    try {
      if (nextState && wrapperRef.current?.requestFullscreen) {
        await wrapperRef.current.requestFullscreen();
      } else if (!nextState && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (e) {
      // CSS fixed-viewport fallback handles embedded frames or iOS where Fullscreen API is blocked
    }
  };

  const handleRecenter = () => {
    const map = mapInstanceRef.current;
    if (!map || !lastBoundsRef.current) return;
    isProgrammaticMoveRef.current = true;
    try {
      map.fitBounds(lastBoundsRef.current, { padding: [36, 36], maxZoom: 15 });
      userInteractedRef.current = false;
      hasFittedRef.current = true;
      setUserMovedMap(false);
    } finally {
      setTimeout(() => {
        isProgrammaticMoveRef.current = false;
      }, 250);
    }
  };

  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const initialLat =
        busLocation?.latitude ||
        stops[0]?.stop?.latitude ||
        stops[0]?.latitude ||
        HYDERABAD_DEFAULT_CENTER[0];
      const initialLng =
        busLocation?.longitude ||
        stops[0]?.stop?.longitude ||
        stops[0]?.longitude ||
        HYDERABAD_DEFAULT_CENTER[1];

      const map = L.map(mapContainerRef.current, {
        center: [initialLat, initialLng],
        zoom: 12,
        zoomControl: true,
        tap: true,
        touchZoom: true,
        dragging: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors | Campus Bus Mate',
        maxZoom: 19,
      }).addTo(map);

      // Mark manual user zoom/drag so periodic telemetry refreshes never reset viewport
      map.on('zoomstart', () => {
        if (!isProgrammaticMoveRef.current) {
          userInteractedRef.current = true;
          setUserMovedMap(true);
        }
      });
      map.on('dragstart', () => {
        if (!isProgrammaticMoveRef.current) {
          userInteractedRef.current = true;
          setUserMovedMap(true);
        }
      });

      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;

    layersRef.current.forEach((layer) => {
      try {
        layer.remove();
      } catch (e) {}
    });
    layersRef.current = [];

    const boundsPoints = [];

    // 1. Multi-Route Mode
    if (routes && routes.length > 0) {
      routes.forEach((r) => {
        if (r.roadGeometry && r.roadGeometry.length >= 2 && r.routingStatus !== 'error') {
          const poly = L.polyline(r.roadGeometry, {
            color: r.color || '#2563EB',
            weight: 4,
            opacity: 0.82,
          })
            .bindPopup(
              `<div style="font-family: Inter, sans-serif; padding: 4px;">
                <div style="font-weight:700; color:#142D4E; font-size:13px;">${r.name}</div>
                ${r.collegeId?.collegeName ? `<div style="font-size:10px; color:#2563EB; font-weight:600;">${r.collegeId.collegeName}</div>` : ''}
                <div style="font-size:11px; color:#64748B; margin-top:2px;">Morning: ${r.morningPickupTime || '8:00 AM'} • Evening: ${r.eveningDepartureTime || '4:35 PM'}</div>
                <div style="font-size:11px; color:#0D9488; margin-top:2px;">${r.distanceKm} km road route</div>
              </div>`
            )
            .addTo(map);
          layersRef.current.push(poly);
          r.roadGeometry.forEach((pt) => boundsPoints.push(pt));
        }

        if (r.endPoint?.latitude && r.endPoint?.longitude) {
          boundsPoints.push([r.endPoint.latitude, r.endPoint.longitude]);
        }
      });
    }

    // 2. Single-Route Road Polyline
    if (routes.length === 0 && roadGeometry && roadGeometry.length >= 2 && routingStatus !== 'error') {
      const roadPoly = L.polyline(roadGeometry, {
        color: routeColor || '#2563EB',
        weight: 5,
        opacity: 0.88,
        lineJoin: 'round',
      }).addTo(map);
      layersRef.current.push(roadPoly);
      roadGeometry.forEach((pt) => boundsPoints.push(pt));
    }

    // 2.5 Student-to-Stop Mode Polyline (Walking / Bike / Car)
    if (Array.isArray(studentToStopGeometry) && studentToStopGeometry.length >= 2) {
      const modeColor =
        studentTravelMode === 'car' ? '#7C3AED' : studentTravelMode === 'bike' ? '#0284C7' : '#0D9488';
      const studentRoutePoly = L.polyline(studentToStopGeometry, {
        color: modeColor,
        weight: 4,
        opacity: 0.9,
        dashArray: studentTravelMode === 'walking' ? '6, 8' : undefined,
      }).addTo(map);
      layersRef.current.push(studentRoutePoly);
    }

    // 3. Stops Markers in Travel Sequence
    if (stops && stops.length > 0) {
      stops.forEach((s, idx) => {
        const stopObj = s.stop || s;
        const lat = stopObj?.latitude;
        const lng = stopObj?.longitude;
        const name = stopObj?.name || `Stop ${idx + 1}`;
        const order = s.order || idx + 1;

        if (typeof lat === 'number' && typeof lng === 'number') {
          boundsPoints.push([lat, lng]);

          const upperName = name.toUpperCase();
          const isCampusTerminal = upperName === 'VCE' || upperName === 'CBIT' || upperName.includes('CAMPUS MAIN');
          let state = 'upcoming';
          if (idx === stops.length - 1 && isCampusTerminal) {
            state = 'destination';
          } else if (idx === 0 && isCampusTerminal) {
            state = 'college_origin';
          } else if (highlightStopName && name.toLowerCase().includes(highlightStopName.toLowerCase())) {
            state = 'highlight';
          } else if (nextStopName && name === nextStopName) {
            state = 'next';
          } else if (currentStopOrder > 0 && order < currentStopOrder) {
            state = 'completed';
          }

          const marker = L.marker([lat, lng], {
            icon: createStopIcon(order, state, isCampusTerminal && (idx === 0 || idx === stops.length - 1) ? `${order}·${upperName}` : null),
            zIndexOffset: state === 'highlight' || state === 'next' ? 600 : 100,
          })
            .addTo(map)
            .bindPopup(`
              <div style="font-family: Inter, sans-serif; padding: 4px; min-width: 150px;">
                <div style="font-weight: 700; color: #142D4E; font-size: 13px;">Stop ${order}: ${name}</div>
                ${stopObj.area ? `<div style="font-size: 11px; color: #64748B; margin-top: 2px;">${stopObj.area}</div>` : ''}
                ${state === 'next' ? '<div style="display:inline-block; margin-top:4px; background:#CCFBF1; color:#0F766E; font-size:10px; font-weight:700; padding:2px 6px; border-radius:4px;">Next Upcoming Stop</div>' : ''}
                ${state === 'completed' ? '<div style="display:inline-block; margin-top:4px; background:#F1F5F9; color:#475569; font-size:10px; font-weight:600; padding:2px 6px; border-radius:4px;">Completed</div>' : ''}
              </div>
            `);
          layersRef.current.push(marker);
        }
      });
    }

    // 4. Multi-Bus Markers
    if (buses && buses.length > 0) {
      buses.forEach((b) => {
        const loc = b.currentLocation;
        if (loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
          boundsPoints.push([loc.latitude, loc.longitude]);
          const bMarker = L.marker([loc.latitude, loc.longitude], {
            icon: createBusIcon(loc.heading || 0, b.busNumber, b.assignedRoute?.color || '#2563EB'),
            zIndexOffset: 1000,
          })
            .addTo(map)
            .bindPopup(`
              <div style="font-family: Inter, sans-serif; padding: 6px;">
                <div style="font-weight: 700; color: #142D4E; font-size: 14px;">${b.busNumber}</div>
                <div style="font-size: 11px; color: #64748B;">${b.assignedRoute?.name || ''}</div>
                <div style="font-size: 12px; color: #1E293B; margin-top: 4px;">Speed: <strong>${Math.round(loc.speed || 0)} km/h</strong></div>
                <div style="font-size: 10px; color: #64748B; margin-top: 3px;">Last GPS: ${loc.updatedAt ? new Date(loc.updatedAt).toLocaleTimeString() : 'Active'}</div>
              </div>
            `);
          layersRef.current.push(bMarker);
        }
      });
    }

    // 4.5 Student Current Location Pin
    if (
      studentLocation &&
      typeof studentLocation.latitude === 'number' &&
      typeof studentLocation.longitude === 'number'
    ) {
      boundsPoints.push([studentLocation.latitude, studentLocation.longitude]);
      const studentPin = L.circleMarker([studentLocation.latitude, studentLocation.longitude], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2.5,
        fillColor: '#0D9488',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindPopup('<div style="font-family: Inter, sans-serif; font-size: 12px; font-weight: 700; color: #0F766E;">Your Current Location</div>');
      layersRef.current.push(studentPin);
    }

    // 5. Single Live Tracked Bus Marker
    if (
      busLocation &&
      typeof busLocation.latitude === 'number' &&
      typeof busLocation.longitude === 'number'
    ) {
      const { latitude, longitude, heading = 0, speed = 0, updatedAt } = busLocation;
      boundsPoints.push([latitude, longitude]);

      const singleBusMarker = L.marker([latitude, longitude], {
        icon: createBusIcon(heading, busNumber, routeColor),
        zIndexOffset: 1000,
      })
        .addTo(map)
        .bindPopup(`
          <div style="font-family: Inter, sans-serif; padding: 6px; min-width: 185px;">
            <div style="font-weight: 700; color: #142D4E; font-size: 14px; margin-bottom: 2px;">${busNumber}</div>
            ${busMeta?.registrationNumber ? `<div style="font-size: 11px; color: #64748B;">Reg: ${busMeta.registrationNumber}</div>` : ''}
            ${busMeta?.routeName ? `<div style="font-size: 11px; color: #1E293B; margin-top: 2px;">Route: ${busMeta.routeName}</div>` : ''}
            ${busMeta?.driverName ? `<div style="font-size: 11px; color: #1E293B;">Driver: ${busMeta.driverName}</div>` : ''}
            <div style="font-size: 12px; color: #1E293B; margin-top: 4px;">Speed: <strong>${Math.round(speed || 0)} km/h</strong>${busMeta?.direction ? ` • ${busMeta.direction}` : ''}</div>
            ${nextStopName ? `<div style="font-size: 12px; color: #0D9488; margin-top: 3px; font-weight:600;">Next: ${nextStopName}</div>` : ''}
            <div style="font-size: 10px; color: #64748B; margin-top: 4px;">Last GPS: ${updatedAt ? new Date(updatedAt).toLocaleTimeString() : 'Live'}</div>
          </div>
        `);
      layersRef.current.push(singleBusMarker);
    }

    if (boundsPoints.length > 0) {
      try {
        lastBoundsRef.current = L.latLngBounds(boundsPoints);
      } catch (e) {}
    }

    // Fit map ONLY once when context first loads and ONLY if user hasn't manually zoomed/panned
    if (
      fitOnLoad &&
      boundsPoints.length > 0 &&
      !hasFittedRef.current &&
      !userInteractedRef.current
    ) {
      isProgrammaticMoveRef.current = true;
      try {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 15 });
        hasFittedRef.current = true;
      } catch (e) {
      } finally {
        setTimeout(() => {
          isProgrammaticMoveRef.current = false;
        }, 250);
      }
    }

    setTimeout(() => {
      mapInstanceRef.current?.invalidateSize({ pan: false });
    }, 100);
  }, [
    busLocation?.latitude,
    busLocation?.longitude,
    busLocation?.heading,
    busMeta?.registrationNumber,
    busMeta?.routeName,
    busMeta?.driverName,
    busMeta?.direction,
    studentLocation?.latitude,
    studentLocation?.longitude,
    studentToStopGeometry,
    studentTravelMode,
    buses,
    routes,
    stops,
    roadGeometry,
    routeColor,
    routingStatus,
    busNumber,
    nextStopName,
    highlightStopName,
    currentStopOrder,
    fitOnLoad,
    derivedContextKey,
  ]);

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9999] w-screen h-screen bg-white flex flex-col'
          : `relative w-full rounded-xl overflow-hidden border border-campus-border shadow-soft bg-white ${className}`
      }
    >
      <div
        ref={mapContainerRef}
        style={{ height: isFullscreen ? '100%' : height }}
        className="w-full min-h-[280px] flex-1"
      />

      {(hasSingleRouteError || failedMultiRoutes.length > 0) && (
        <div className="absolute bottom-3 left-3 right-3 z-[450] bg-rose-50/95 backdrop-blur border border-rose-300 text-rose-800 px-3.5 py-2.5 rounded-xl shadow-card flex items-center gap-2 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
          <span>
            {hasSingleRouteError
              ? routingError || 'Road route path could not be calculated between stops. Straight-line fallback is disabled.'
              : `${failedMultiRoutes.length} route(s) failed road calculation. Recalculate road routes in Route Management.`}
          </span>
        </div>
      )}

      {/* Top-Right Controls: Status Badge + Optional Recenter + Full Screen Toggle */}
      <div className="absolute top-3 right-3 z-[500] flex items-center gap-2">
        <div className="hidden sm:flex bg-white/95 backdrop-blur px-2.5 py-1.5 rounded-lg border border-campus-border shadow-card items-center gap-1.5 text-[11px] font-semibold text-campus-navy">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span>Road Network</span>
        </div>

        {userMovedMap && (
          <button
            type="button"
            onClick={handleRecenter}
            title="Fit route to view"
            aria-label="Fit route to view"
            className="bg-white/95 hover:bg-slate-50 backdrop-blur px-2.5 py-1.5 rounded-lg border border-campus-border shadow-card text-[11px] font-semibold text-campus-navy flex items-center gap-1 transition"
          >
            <Crosshair className="w-3.5 h-3.5 text-campus-royal" />
            <span className="hidden sm:inline">Fit</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
          aria-label={isFullscreen ? 'Exit Full Screen' : 'Expand Full Screen'}
          className="bg-white/95 hover:bg-slate-50 backdrop-blur p-2 sm:px-2.5 sm:py-1.5 rounded-lg border border-campus-border shadow-card text-campus-navy flex items-center gap-1.5 text-[11px] font-bold transition"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-4 h-4 text-rose-600" />
              <span>Exit Full Screen</span>
            </>
          ) : (
            <Maximize2 className="w-4 h-4 text-campus-royal" />
          )}
        </button>
      </div>
    </div>
  );
}
