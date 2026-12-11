import React, { useState, useRef, useEffect } from 'react';
import { Clock, X, Check } from 'lucide-react';

export function parseTimeToParts(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const mins = ((Math.round(value) % 1440) + 1440) % 1440;
    const h24 = Math.floor(mins / 60);
    const minute = mins % 60;
    const period = h24 >= 12 ? 'PM' : 'AM';
    let hour12 = h24 % 12;
    if (hour12 === 0) hour12 = 12;
    return { hour12, minute, period };
  }

  const str = String(value || '8:00 AM').trim();
  const match = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return { hour12: 8, minute: 0, period: 'AM' };
  let h = parseInt(match[1], 10);
  const m = Math.max(0, Math.min(59, parseInt(match[2], 10)));
  let period = (match[3] || '').toUpperCase();
  if (!period) {
    period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
  } else {
    h = ((h - 1 + 12) % 12) + 1;
  }
  return { hour12: h, minute: m, period };
}

export function partsToMinutes({ hour12, minute, period }) {
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  return h24 * 60 + minute;
}

export function partsToFormatted({ hour12, minute, period }) {
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

/**
 * Interactive Circular Analog Clock Time Picker Modal
 * Features rotatable clock hand with draggable ball knob, Hour (1-12) & Minute (0-59) modes, AM/PM switch.
 */
export function CircularTimePickerModal({
  isOpen,
  title = 'Select Schedule Time',
  value = '8:00 AM',
  onSave,
  onCancel,
}) {
  const initial = parseTimeToParts(value);
  const [hour12, setHour12] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [period, setPeriod] = useState(initial.period);
  const [mode, setMode] = useState('hour'); // 'hour' | 'minute'
  const [isDragging, setIsDragging] = useState(false);

  const clockRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      const parsed = parseTimeToParts(value);
      setHour12(parsed.hour12);
      setMinute(parsed.minute);
      setPeriod(parsed.period);
      setMode('hour');
    }
  }, [isOpen, value]);

  if (!isOpen) return null;

  const DIAL_SIZE = 256;
  const CENTER = DIAL_SIZE / 2;
  const LABEL_RADIUS = 96;
  const HAND_LENGTH = 94;

  const currentAngleDeg =
    mode === 'hour' ? (hour12 % 12) * 30 : minute * 6;
  const currentAngleRad = ((currentAngleDeg - 90) * Math.PI) / 180;
  const knobX = CENTER + HAND_LENGTH * Math.cos(currentAngleRad);
  const knobY = CENTER + HAND_LENGTH * Math.sin(currentAngleRad);

  const updateAngleFromPointer = (clientX, clientY) => {
    if (!clockRef.current) return;
    const rect = clockRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;

    let angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (angleDeg < 0) angleDeg += 360;

    if (mode === 'hour') {
      const snappedHour = Math.round(angleDeg / 30) % 12;
      setHour12(snappedHour === 0 ? 12 : snappedHour);
    } else {
      const snappedMin = Math.round(angleDeg / 6) % 60;
      setMinute(snappedMin);
    }
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    setIsDragging(true);
    if (e.currentTarget.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    if (mode === 'hour') {
      setMode('minute');
    }
  };

  const handleConfirm = () => {
    const minutes = partsToMinutes({ hour12, minute, period });
    const formatted = partsToFormatted({ hour12, minute, period });
    onSave({ minutes, formatted, hour12, minute, period });
  };

  const dialMarks =
    mode === 'hour'
      ? Array.from({ length: 12 }, (_, idx) => {
          const val = idx === 0 ? 12 : idx;
          return { val, angle: idx * 30, label: String(val) };
        })
      : Array.from({ length: 12 }, (_, idx) => {
          const val = idx * 5;
          return { val, angle: val * 6, label: String(val).padStart(2, '0') };
        });

  return (
    <div
      className="fixed inset-0 z-[1200] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="bg-white w-full max-w-sm rounded-3xl shadow-elevated border border-campus-border overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Digital Readout & Mode Switch */}
        <div className="bg-campus-navy text-white p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-teal-300" />
              {title}
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-teal-200">
              IST • Asia/Kolkata
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-1 font-mono select-none">
              <button
                type="button"
                onClick={() => setMode('hour')}
                className={`px-3 py-1.5 rounded-xl text-3xl font-bold transition ${
                  mode === 'hour'
                    ? 'bg-campus-royal text-white shadow-sm'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
                title="Select Hour"
              >
                {String(hour12).padStart(2, '0')}
              </button>
              <span className="text-3xl font-bold text-slate-400">:</span>
              <button
                type="button"
                onClick={() => setMode('minute')}
                className={`px-3 py-1.5 rounded-xl text-3xl font-bold transition ${
                  mode === 'minute'
                    ? 'bg-campus-royal text-white shadow-sm'
                    : 'bg-white/10 text-slate-300 hover:text-white'
                }`}
                title="Select Minutes"
              >
                {String(minute).padStart(2, '0')}
              </button>
            </div>

            <div className="flex flex-col gap-1">
              {['AM', 'PM'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    period === p
                      ? 'bg-campus-teal text-white shadow-xs'
                      : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-slate-300 mt-2">
            {mode === 'hour'
              ? 'Drag the clock ball or tap to choose Hour (1–12)'
              : 'Drag the clock ball smoothly around the dial for exact Minute (00–59)'}
          </p>
        </div>

        {/* Interactive Circular Analog Clock Face */}
        <div className="p-6 flex flex-col items-center bg-slate-50/70">
          <div
            ref={clockRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => setIsDragging(false)}
            style={{ width: DIAL_SIZE, height: DIAL_SIZE, touchAction: 'none' }}
            className="relative rounded-full bg-white border-2 border-campus-border shadow-inner select-none cursor-pointer"
          >
            {/* Minor minute tick marks when in minute mode */}
            {mode === 'minute' &&
              Array.from({ length: 60 }, (_, m) => {
                const rad = ((m * 6 - 90) * Math.PI) / 180;
                const rOuter = 122;
                const rInner = m % 5 === 0 ? 114 : 118;
                const x1 = CENTER + rInner * Math.cos(rad);
                const y1 = CENTER + rInner * Math.sin(rad);
                const x2 = CENTER + rOuter * Math.cos(rad);
                const y2 = CENTER + rOuter * Math.sin(rad);
                return (
                  <svg
                    key={m}
                    width={DIAL_SIZE}
                    height={DIAL_SIZE}
                    className="absolute inset-0 pointer-events-none"
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={m === minute ? '#0D9488' : m % 5 === 0 ? '#94A3B8' : '#E2E8F0'}
                      strokeWidth={m === minute ? 2.5 : 1.2}
                    />
                  </svg>
                );
              })}

            {/* Rotating Clock Hand & Draggable Circular Ball */}
            <svg width={DIAL_SIZE} height={DIAL_SIZE} className="absolute inset-0 pointer-events-none">
              <line
                x1={CENTER}
                y1={CENTER}
                x2={knobX}
                y2={knobY}
                stroke="#2563EB"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <circle cx={CENTER} cy={CENTER} r="5" fill="#142D4E" />
              <circle
                cx={knobX}
                cy={knobY}
                r="17"
                fill="#2563EB"
                stroke="#FFFFFF"
                strokeWidth="3"
                style={{ filter: 'drop-shadow(0 3px 6px rgba(37, 99, 235, 0.45))' }}
              />
            </svg>

            {/* Dial Numbers */}
            {dialMarks.map((mark) => {
              const rad = ((mark.angle - 90) * Math.PI) / 180;
              const x = CENTER + LABEL_RADIUS * Math.cos(rad);
              const y = CENTER + LABEL_RADIUS * Math.sin(rad);
              const isSelected =
                mode === 'hour' ? mark.val === hour12 : mark.val === minute;
              return (
                <div
                  key={mark.val}
                  style={{ left: x, top: y }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold pointer-events-none transition-colors ${
                    isSelected ? 'text-white' : 'text-campus-navy'
                  }`}
                >
                  {mark.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-white border-t border-campus-border flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-campus-muted">
            <button
              type="button"
              onClick={() => setMode(mode === 'hour' ? 'minute' : 'hour')}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-campus-navy transition"
            >
              {mode === 'hour' ? 'Switch to Minutes' : 'Switch to Hours'}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-campus-muted hover:bg-slate-100 flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-campus-royal hover:bg-campus-royal-hover text-white text-xs font-bold shadow-sm flex items-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              Save Time
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Clickable form field opening CircularTimePickerModal (no raw text input required)
 */
export function CircularTimeField({
  label,
  title,
  value,
  onChange,
  disabled = false,
  compact = false,
}) {
  const [open, setOpen] = useState(false);
  const parsed = parseTimeToParts(value);
  const display = partsToFormatted(parsed);

  return (
    <div>
      {label && <label className="block text-xs font-semibold text-campus-dark mb-1">{label}</label>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen(true)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border border-campus-border bg-white hover:border-campus-royal transition text-left disabled:opacity-50 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
      >
        <span className="font-mono font-bold text-campus-navy">{display}</span>
        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-campus-royal">
          <Clock className="w-3 h-3" />
          Set Clock
        </span>
      </button>

      <CircularTimePickerModal
        isOpen={open}
        title={title || label || 'Set Time'}
        value={display}
        onCancel={() => setOpen(false)}
        onSave={(result) => {
          setOpen(false);
          onChange(result);
        }}
      />
    </div>
  );
}

export default CircularTimePickerModal;
