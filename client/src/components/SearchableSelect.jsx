import React, { useState, useRef, useMemo } from 'react';
import { ChevronDown, Search, Check, X } from 'lucide-react';
import useClickOutside from '../hooks/useClickOutside';
import { smartFuzzyFilter } from '../utils/fuzzySearch';

/**
 * Reusable searchable dropdown component for Colleges, Buses, Routes, and Stops.
 * Automatically closes on outside click or Escape key.
 */
export default function SearchableSelect({
  options = [],
  value = '',
  onChange,
  placeholder = 'Select an option...',
  searchPlaceholder = 'Type to search...',
  emptyText = 'No matching options found',
  disabled = false,
  allowClear = false,
  clearLabel = 'All',
  className = '',
  getOptionValue = (opt) => opt.value ?? opt._id ?? opt.id,
  getOptionLabel = (opt) => opt.label ?? opt.collegeName ?? opt.name ?? '',
  getOptionSubLabel = (opt) => opt.subLabel ?? opt.location ?? opt.city ?? '',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);

  useClickOutside(containerRef, () => setIsOpen(false), isOpen);

  const selectedOption = useMemo(
    () => options.find((opt) => String(getOptionValue(opt)) === String(value)),
    [options, value, getOptionValue]
  );

  const filteredOptions = useMemo(() => {
    const term = search.trim();
    if (!term) return options;
    return smartFuzzyFilter(options, term, [
      { name: 'label', weight: 2, getFn: (opt) => getOptionLabel(opt) },
      { name: 'subLabel', weight: 1.2, getFn: (opt) => getOptionSubLabel(opt) },
      { name: 'code', weight: 1.5, getFn: (opt) => opt.code || '' },
      { name: 'city', weight: 1, getFn: (opt) => opt.city || '' },
    ]);
  }, [options, search, getOptionLabel, getOptionSubLabel]);

  const handleSelect = (val) => {
    onChange(val);
    setIsOpen(false);
    setSearch('');
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs rounded-xl border transition text-left ${
          disabled
            ? 'bg-slate-100 text-slate-400 border-campus-border cursor-not-allowed'
            : 'bg-white text-campus-dark border-campus-border hover:border-campus-royal focus:outline-none focus:ring-2 focus:ring-campus-royal/20'
        }`}
      >
        <div className="min-w-0 flex-1">
          {selectedOption ? (
            <div className="truncate font-semibold text-campus-navy">
              {getOptionLabel(selectedOption)}
              {getOptionSubLabel(selectedOption) ? (
                <span className="font-normal text-campus-muted ml-1.5">
                  • {getOptionSubLabel(selectedOption)}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-slate-400 truncate block">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {allowClear && value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                handleSelect('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  handleSelect('');
                }
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-campus-dark"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-campus-border rounded-xl shadow-elevated z-[60] overflow-hidden">
          <div className="p-2 border-b border-campus-border bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-campus-border bg-white focus:outline-none focus:border-campus-royal"
              />
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {allowClear && (
              <button
                type="button"
                onClick={() => handleSelect('')}
                className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between hover:bg-blue-50/70 transition ${
                  !value ? 'bg-blue-50/60 font-bold text-campus-royal' : 'text-campus-dark'
                }`}
              >
                <span>{clearLabel}</span>
                {!value && <Check className="w-3.5 h-3.5 text-campus-royal" />}
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-xs text-campus-muted">{emptyText}</div>
            ) : (
              filteredOptions.map((opt) => {
                const optVal = getOptionValue(opt);
                const isSelected = String(optVal) === String(value);
                const sub = getOptionSubLabel(opt);
                return (
                  <button
                    key={optVal}
                    type="button"
                    onClick={() => handleSelect(optVal)}
                    className={`w-full text-left px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 hover:bg-blue-50/70 transition ${
                      isSelected ? 'bg-blue-50/60' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className={`truncate ${isSelected ? 'font-bold text-campus-royal' : 'font-semibold text-campus-dark'}`}>
                        {getOptionLabel(opt)}
                      </div>
                      {sub && <div className="text-[11px] text-campus-muted truncate">{sub}</div>}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-campus-royal shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
