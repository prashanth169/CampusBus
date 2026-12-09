import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { stopAPI, authAPI } from '../services/api';
import useClickOutside from '../hooks/useClickOutside';
import LoadingSpinner from './LoadingSpinner';
import { Search, MapPin, Check, Navigation } from 'lucide-react';

const HYDERABAD_CENTER = [17.385, 78.44];

const createDraggablePinIcon = () =>
  L.divIcon({
    className: 'location-picker-pin',
    html: `
      <div style="transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center;">
        <div style="width: 38px; height: 38px; background: #2563EB; border: 3px solid #FFFFFF; border-radius: 9999px 9999px 9999px 0; transform: rotate(-45deg); display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(20, 45, 78, 0.4);">
          <div style="width: 12px; height: 12px; background: #FFFFFF; border-radius: 9999px; transform: rotate(45deg);"></div>
        </div>
      </div>
    `,
    iconSize: [38, 38],
    iconAnchor: [0, 0],
  });

let googleMapsScriptPromise = null;
function loadGoogleMapsScript(apiKey) {
  if (window.google?.maps?.places) return Promise.resolve();
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  googleMapsScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Maps API'));
    document.head.appendChild(script);
  });
  return googleMapsScriptPromise;
}

export default function LocationPickerMap({
  initialName = '',
  initialArea = 'Hyderabad',
  initialAddress = '',
  initialLat = null,
  initialLng = null,
  existingStops = [],
  onSave,
  onCancel,
  saving = false,
}) {
  const mapRef = useRef(null);
  const searchInputRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const googleGeocoderRef = useRef(null);
  const searchBoxRef = useRef(null);
  const skipNextGeocodeRef = useRef(Boolean(initialName));

  const [useGoogleMap, setUseGoogleMap] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialName || '');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const [stopName, setStopName] = useState(initialName || '');
  const [areaName, setAreaName] = useState(initialArea || 'Hyderabad');
  const [address, setAddress] = useState(initialAddress || '');
  const [coords, setCoords] = useState(
    typeof initialLat === 'number' && typeof initialLng === 'number'
      ? { lat: initialLat, lng: initialLng }
      : { lat: HYDERABAD_CENTER[0], lng: HYDERABAD_CENTER[1] }
  );
  const [hasPicked, setHasPicked] = useState(
    typeof initialLat === 'number' && typeof initialLng === 'number'
  );
  const [reversing, setReversing] = useState(false);

  useClickOutside(searchBoxRef, () => setShowDropdown(false), showDropdown);

  const updateReverseAddress = async (lat, lng) => {
    setReversing(true);
    try {
      if (googleGeocoderRef.current) {
        googleGeocoderRef.current.geocode({ location: { lat, lng } }, (results, status) => {
          if (status === 'OK' && results?.[0]) {
            setAddress(results[0].formatted_address || '');
            const comps = results[0].address_components || [];
            const loc =
              comps.find((c) => c.types.includes('sublocality_level_1') || c.types.includes('neighborhood'))
                ?.long_name ||
              comps.find((c) => c.types.includes('locality'))?.long_name;
            if (loc) setAreaName(loc);
          }
          setReversing(false);
        });
        return;
      }

      const res = await stopAPI.reverseGeocode(lat, lng);
      if (res.data?.success && res.data.result) {
        if (res.data.result.address) setAddress(res.data.result.address);
        if (res.data.result.area) setAreaName(res.data.result.area);
      }
    } catch (e) {
      // Ignore reverse lookup errors
    } finally {
      setReversing(false);
    }
  };

  // Initialize either Google Maps (when key configured) or Leaflet + OpenStreetMap
  useEffect(() => {
    let cancelled = false;
    const startLat = typeof initialLat === 'number' ? initialLat : HYDERABAD_CENTER[0];
    const startLng = typeof initialLng === 'number' ? initialLng : HYDERABAD_CENTER[1];
    const startZoom = typeof initialLat === 'number' ? 16 : 12;

    async function initMap() {
      let gKey = null;
      try {
        const cfg = await authAPI.getConfig();
        if (cfg.data?.googleMapsEnabled && cfg.data?.googleMapsApiKey) {
          gKey = cfg.data.googleMapsApiKey;
        }
      } catch (e) {}

      if (cancelled || !mapRef.current) return;

      if (gKey) {
        try {
          await loadGoogleMapsScript(gKey);
          if (cancelled || !mapRef.current || !window.google?.maps) return;

          const gMap = new window.google.maps.Map(mapRef.current, {
            center: { lat: startLat, lng: startLng },
            zoom: startZoom,
            mapTypeControl: false,
            streetViewControl: false,
          });

          const gMarker = new window.google.maps.Marker({
            position: { lat: startLat, lng: startLng },
            map: gMap,
            draggable: true,
          });

          googleGeocoderRef.current = new window.google.maps.Geocoder();

          // Plot nearby existing stops for context without crowding UI
          existingStops.slice(0, 120).forEach((st) => {
            if (typeof st.latitude === 'number' && typeof st.longitude === 'number') {
              new window.google.maps.Marker({
                position: { lat: st.latitude, lng: st.longitude },
                map: gMap,
                title: st.name,
                icon: {
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 5,
                  fillColor: '#142D4E',
                  fillOpacity: 0.65,
                  strokeColor: '#FFFFFF',
                  strokeWeight: 1.5,
                },
              });
            }
          });

          // Wire native Google Places Autocomplete on search box when Places library loaded
          if (searchInputRef.current && window.google.maps.places?.Autocomplete) {
            const ac = new window.google.maps.places.Autocomplete(searchInputRef.current, {
              componentRestrictions: { country: 'in' },
              fields: ['name', 'formatted_address', 'geometry', 'address_components'],
            });
            ac.addListener('place_changed', () => {
              const place = ac.getPlace();
              if (!place?.geometry?.location) return;
              const lat = Number(place.geometry.location.lat().toFixed(6));
              const lng = Number(place.geometry.location.lng().toFixed(6));
              skipNextGeocodeRef.current = true;
              setShowDropdown(false);
              setSearchQuery(place.name || place.formatted_address || '');
              setStopName(place.name || stopName);
              setAddress(place.formatted_address || '');
              const comps = place.address_components || [];
              const loc =
                comps.find((c) => c.types.includes('sublocality_level_1') || c.types.includes('neighborhood'))
                  ?.long_name || 'Hyderabad';
              setAreaName(loc);
              setCoords({ lat, lng });
              setHasPicked(true);
              gMarker.setPosition({ lat, lng });
              gMap.panTo({ lat, lng });
              gMap.setZoom(17);
            });
          }

          gMarker.addListener('dragend', () => {
            const pos = gMarker.getPosition();
            const lat = Number(pos.lat().toFixed(6));
            const lng = Number(pos.lng().toFixed(6));
            setCoords({ lat, lng });
            setHasPicked(true);
            updateReverseAddress(lat, lng);
          });

          gMap.addListener('click', (e) => {
            const lat = Number(e.latLng.lat().toFixed(6));
            const lng = Number(e.latLng.lng().toFixed(6));
            gMarker.setPosition({ lat, lng });
            setCoords({ lat, lng });
            setHasPicked(true);
            updateReverseAddress(lat, lng);
          });

          mapInstanceRef.current = { type: 'google', map: gMap };
          markerRef.current = { type: 'google', marker: gMarker };
          setUseGoogleMap(true);
          return;
        } catch (err) {
          console.warn('Falling back to Leaflet map:', err.message);
        }
      }

      if (mapInstanceRef.current) return;

      const map = L.map(mapRef.current, {
        center: [startLat, startLng],
        zoom: startZoom,
        tap: true,
        touchZoom: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap | Hyderabad',
        maxZoom: 19,
      }).addTo(map);

      existingStops.slice(0, 120).forEach((st) => {
        if (typeof st.latitude === 'number' && typeof st.longitude === 'number') {
          L.circleMarker([st.latitude, st.longitude], {
            radius: 5,
            color: '#FFFFFF',
            weight: 1.5,
            fillColor: '#142D4E',
            fillOpacity: 0.65,
          })
            .addTo(map)
            .bindTooltip(st.name, { direction: 'top' });
        }
      });

      const marker = L.marker([startLat, startLng], {
        draggable: true,
        icon: createDraggablePinIcon(),
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const lat = Number(pos.lat.toFixed(6));
        const lng = Number(pos.lng.toFixed(6));
        setCoords({ lat, lng });
        setHasPicked(true);
        updateReverseAddress(lat, lng);
      });

      map.on('click', (e) => {
        const lat = Number(e.latlng.lat.toFixed(6));
        const lng = Number(e.latlng.lng.toFixed(6));
        marker.setLatLng([lat, lng]);
        setCoords({ lat, lng });
        setHasPicked(true);
        updateReverseAddress(lat, lng);
      });

      mapInstanceRef.current = { type: 'leaflet', map };
      markerRef.current = { type: 'leaflet', marker };
      setTimeout(() => map.invalidateSize(), 200);
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapInstanceRef.current?.type === 'leaflet') {
        mapInstanceRef.current.map.remove();
      }
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Debounced location search (Google Places via backend/JS + Nominatim + Local Shared Stops)
  useEffect(() => {
    if (skipNextGeocodeRef.current) {
      skipNextGeocodeRef.current = false;
      return;
    }

    const q = searchQuery.trim();
    if (!q || q.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await stopAPI.geocode(q);
        if (res.data.success) {
          setSuggestions(res.data.suggestions || []);
          setShowDropdown(true);
        }
      } catch (err) {
        console.warn('Geocode search error:', err);
      } finally {
        setSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const moveMarkerAndMap = (lat, lng, zoom = 16) => {
    if (!mapInstanceRef.current || !markerRef.current) return;
    if (mapInstanceRef.current.type === 'google') {
      markerRef.current.marker.setPosition({ lat, lng });
      mapInstanceRef.current.map.panTo({ lat, lng });
      mapInstanceRef.current.map.setZoom(zoom);
    } else {
      markerRef.current.marker.setLatLng([lat, lng]);
      mapInstanceRef.current.map.setView([lat, lng], zoom, { animate: true });
    }
  };

  const handleSelectSuggestion = (item) => {
    skipNextGeocodeRef.current = true;
    setShowDropdown(false);
    setSearchQuery(item.name);
    setStopName(item.name);
    setAreaName(item.area || 'Hyderabad');
    setAddress(item.address || item.displayName || `${item.name}, Hyderabad`);
    const lat = Number(Number(item.latitude).toFixed(6));
    const lng = Number(Number(item.longitude).toFixed(6));
    setCoords({ lat, lng });
    setHasPicked(true);
    moveMarkerAndMap(lat, lng, 17);
  };

  const handleManualCoordinateChange = (field, rawVal) => {
    const num = Number(rawVal);
    if (!Number.isFinite(num)) {
      setCoords((prev) => ({ ...prev, [field]: rawVal }));
      return;
    }
    const next = {
      lat: field === 'lat' ? num : Number(coords.lat),
      lng: field === 'lng' ? num : Number(coords.lng),
    };
    setCoords(next);
    if (
      Number.isFinite(next.lat) &&
      Number.isFinite(next.lng) &&
      next.lat >= -90 &&
      next.lat <= 90 &&
      next.lng >= -180 &&
      next.lng <= 180
    ) {
      setHasPicked(true);
      moveMarkerAndMap(next.lat, next.lng, 16);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!stopName.trim()) {
      alert('Please search and select a location or enter a stop name.');
      return;
    }
    onSave({
      name: stopName.trim(),
      area: areaName.trim() || 'Hyderabad',
      address: address.trim() || `${stopName.trim()}, ${areaName.trim() || 'Hyderabad'}`,
      latitude: coords.lat,
      longitude: coords.lng,
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* 1. Location Search */}
      <div className="relative" ref={searchBoxRef}>
        <label className="block text-xs font-semibold text-campus-dark mb-1">
          Search Location ({useGoogleMap ? 'Google Maps Places & Shared Stops' : 'Map Search & Shared Stops'})
        </label>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
            placeholder="Search Mehdipatnam, Tarnaka, Uppal, Gachibowli..."
            className="w-full pl-10 pr-10 py-2.5 text-sm sm:text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
          />
          {searching && (
            <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
              <LoadingSpinner size="xs" color="primary" inline />
            </div>
          )}
        </div>

        {showDropdown && suggestions.length > 0 && (
          <div className="absolute left-0 right-0 mt-1 bg-white border border-campus-border rounded-xl shadow-elevated z-[1000] max-h-56 overflow-y-auto divide-y divide-campus-border">
            {suggestions.map((item) => (
              <button
                key={item.placeId}
                type="button"
                onClick={() => handleSelectSuggestion(item)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 transition flex items-start gap-2.5"
              >
                <MapPin className="w-4 h-4 text-campus-royal shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-campus-navy truncate">{item.name}</span>
                    {item.isSavedStop && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-campus-teal shrink-0">
                        Shared Stop
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-campus-muted line-clamp-1">{item.displayName}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2. Stop Name & Locality */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold text-campus-dark mb-1">Stop Name</label>
          <input
            type="text"
            required
            value={stopName}
            onChange={(e) => setStopName(e.target.value)}
            placeholder="e.g. Mehdipatnam"
            className="w-full px-3.5 py-2 text-sm sm:text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-campus-dark mb-1">Area / Locality</label>
          <input
            type="text"
            value={areaName}
            onChange={(e) => setAreaName(e.target.value)}
            placeholder="e.g. Mehdipatnam"
            className="w-full px-3.5 py-2 text-sm sm:text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
          />
        </div>
      </div>

      {/* 3. Address */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label className="block text-xs font-semibold text-campus-dark">Selected Location Address</label>
          {reversing && <span className="text-[10px] text-campus-royal font-medium">Updating address...</span>}
        </div>
        <input
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Auto-filled from map selection or marker adjustment"
          className="w-full px-3.5 py-2 text-xs rounded-xl border border-campus-border bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20"
        />
      </div>

      {/* 3.5 Manual Latitude & Longitude Adjustment */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-campus-dark mb-1">Latitude</label>
          <input
            type="number"
            step="0.000001"
            min="-90"
            max="90"
            value={coords.lat}
            onChange={(e) => handleManualCoordinateChange('lat', e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-campus-dark mb-1">Longitude</label>
          <input
            type="number"
            step="0.000001"
            min="-180"
            max="180"
            value={coords.lng}
            onChange={(e) => handleManualCoordinateChange('lng', e.target.value)}
            className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
          />
        </div>
      </div>

      {/* 4. Interactive Map to Drag Marker or Click */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-campus-dark flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-campus-royal" />
            Drag marker, tap map, or adjust coordinates manually
          </span>
          <span className="text-[11px] font-mono font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
            {Number(coords.lat || 0).toFixed(6)}, {Number(coords.lng || 0).toFixed(6)} {hasPicked ? '• Ready' : ''}
          </span>
        </div>

        <div className="relative rounded-xl overflow-hidden border border-campus-border shadow-soft">
          <div ref={mapRef} className="w-full h-[260px] sm:h-[320px] z-10" />
        </div>
      </div>

      {/* 5. Actions */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-campus-border">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100 transition text-center"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-1.5 disabled:opacity-60"
        >
          {saving ? <LoadingSpinner size="xs" color="white" inline label="Saving Stop..." /> : <><Check className="w-4 h-4" />Save Stop Location</>}
        </button>
      </div>
    </form>
  );
}
