import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { stopAPI } from '../services/api';
import { Search, MapPin, Check, Loader2, Navigation } from 'lucide-react';

// Default Hyderabad center (Vasavi College / Mehdipatnam corridor)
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

export default function LocationPickerMap({
  initialName = '',
  initialArea = 'Hyderabad',
  initialLat = null,
  initialLng = null,
  onSave,
  onCancel,
  saving = false,
}) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);

  const [searchQuery, setSearchQuery] = useState(initialName || '');
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  const [stopName, setStopName] = useState(initialName || '');
  const [areaName, setAreaName] = useState(initialArea || 'Hyderabad');
  const [coords, setCoords] = useState(
    typeof initialLat === 'number' && typeof initialLng === 'number'
      ? { lat: initialLat, lng: initialLng }
      : { lat: HYDERABAD_CENTER[0], lng: HYDERABAD_CENTER[1] }
  );
  const [hasPicked, setHasPicked] = useState(
    typeof initialLat === 'number' && typeof initialLng === 'number'
  );

  // Initialize Leaflet map
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const startLat = typeof initialLat === 'number' ? initialLat : HYDERABAD_CENTER[0];
    const startLng = typeof initialLng === 'number' ? initialLng : HYDERABAD_CENTER[1];

    const map = L.map(mapRef.current, {
      center: [startLat, startLng],
      zoom: typeof initialLat === 'number' ? 16 : 12,
      tap: true,
      touchZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap | Hyderabad',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: createDraggablePinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setCoords({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
      setHasPicked(true);
    });

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      marker.setLatLng([lat, lng]);
      setCoords({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
      setHasPicked(true);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Debounced Hyderabad place search
  useEffect(() => {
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

  const handleSelectSuggestion = (item) => {
    setShowDropdown(false);
    setSearchQuery(item.name);
    setStopName(item.name);
    setAreaName(item.area || 'Hyderabad');
    setCoords({ lat: item.latitude, lng: item.longitude });
    setHasPicked(true);

    if (mapInstanceRef.current && markerRef.current) {
      markerRef.current.setLatLng([item.latitude, item.longitude]);
      mapInstanceRef.current.setView([item.latitude, item.longitude], 16, { animate: true });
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
      latitude: coords.lat,
      longitude: coords.lng,
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* 1. Search Hyderabad Place */}
      <div className="relative">
        <label className="block text-xs font-semibold text-campus-dark mb-1">
          Search Place in Hyderabad
        </label>
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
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
            <Loader2 className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-campus-royal animate-spin" />
          )}
        </div>

        {/* Suggestions Dropdown */}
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
                <div className="min-w-0">
                  <div className="text-xs font-bold text-campus-navy truncate">{item.name}</div>
                  <div className="text-[11px] text-campus-muted line-clamp-1">{item.displayName}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2. Stop Display Name (auto-filled from search, editable if desired) */}
      <div>
        <label className="block text-xs font-semibold text-campus-dark mb-1">
          Stop Name
        </label>
        <input
          type="text"
          required
          value={stopName}
          onChange={(e) => setStopName(e.target.value)}
          placeholder="e.g. Mehdipatnam"
          className="w-full px-3.5 py-2.5 text-sm sm:text-xs rounded-xl border border-campus-border bg-white focus:outline-none focus:ring-2 focus:ring-campus-royal/20 focus:border-campus-royal"
        />
      </div>

      {/* 3. Interactive Hyderabad Map to Drag or Tap Pin */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-campus-dark flex items-center gap-1.5">
            <Navigation className="w-3.5 h-3.5 text-campus-royal" />
            Drag marker or tap anywhere on the map to adjust exact stop position
          </span>
          {hasPicked && (
            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              Pin Positioned
            </span>
          )}
        </div>

        <div className="relative rounded-xl overflow-hidden border border-campus-border shadow-soft">
          <div ref={mapRef} className="w-full h-[260px] sm:h-[320px] z-10" />
        </div>
      </div>

      {/* 4. Actions */}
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
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          Save Location
        </button>
      </div>
    </form>
  );
}
