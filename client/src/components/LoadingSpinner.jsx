import React from 'react';

const SIZES = {
  xs: 'w-3.5 h-3.5 border-[2px]',
  sm: 'w-4 h-4 border-[2.5px]',
  md: 'w-7 h-7 border-[3px]',
  lg: 'w-10 h-10 border-[3.5px]',
  xl: 'w-12 h-12 border-[4px]',
};

const COLORS = {
  primary: 'border-campus-royal/20 border-t-campus-royal',
  navy: 'border-campus-navy/20 border-t-campus-navy',
  white: 'border-white/30 border-t-white',
  slate: 'border-slate-300 border-t-slate-600',
};

/**
 * Reusable smooth, fast-rotating circular spinner for Campus Bus Mate.
 */
export default function LoadingSpinner({
  size = 'md',
  color = 'primary',
  label = '',
  fullScreen = false,
  inline = false,
  className = '',
}) {
  const ringClass = SIZES[size] || SIZES.md;
  const colorClass = COLORS[color] || COLORS.primary;

  const spinner = (
    <span
      role="status"
      aria-label={label || 'Loading'}
      className={`inline-block rounded-full ${ringClass} ${colorClass} ${className}`}
      style={{ animation: 'spin 0.6s linear infinite' }}
    />
  );

  if (inline) {
    return (
      <span className="inline-flex items-center gap-2">
        {spinner}
        {label && <span>{label}</span>}
      </span>
    );
  }

  if (fullScreen) {
    return (
      <div className="min-h-[60vh] w-full flex flex-col items-center justify-center gap-3 p-8">
        {spinner}
        {label && <p className="text-xs font-medium text-campus-muted">{label}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-6">
      {spinner}
      {label && <p className="text-xs font-medium text-campus-muted">{label}</p>}
    </div>
  );
}
