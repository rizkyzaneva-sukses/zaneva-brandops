'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchableOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  disabled?: boolean;
}

export interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  label?: string;
  emptyText?: string;
  allowClear?: boolean;
}

interface DropdownRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  openUpward: boolean;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = 'Pilih...',
  searchPlaceholder = 'Cari...',
  disabled = false,
  className,
  label,
  emptyText = 'Tidak ada pilihan cocok',
  allowClear = false,
}: SearchableSelectProps) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const listboxId = `${uid}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [rect, setRect] = useState<DropdownRect | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const haystack = [o.label, o.subtitle || '', o.badge || ''].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [options, query]);

  function findFirstEnabledIndex(list: SearchableOption[]): number {
    return list.findIndex((o) => !o.disabled);
  }

  function findNextEnabledIndex(list: SearchableOption[], current: number, delta: 1 | -1): number {
    if (list.length === 0) return -1;
    let idx = current;
    for (let step = 0; step < list.length; step++) {
      idx = (idx + delta + list.length) % list.length;
      if (!list[idx].disabled) return idx;
    }
    return -1;
  }

  function updatePosition() {
    const el = triggerRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - box.bottom - 12;
    const spaceAbove = box.top - 12;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableHeight = openUpward ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(180, Math.min(320, availableHeight));
    const minWidth = Math.max(box.width, 220);
    const width = Math.min(Math.max(minWidth, box.width), window.innerWidth - 16);
    const left = Math.min(Math.max(8, box.left), window.innerWidth - width - 8);
    const top = openUpward ? Math.max(8, box.top - 6) : box.bottom + 6;
    setRect({ top, left, width, maxHeight, openUpward });
  }

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 10);

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapperRef.current?.contains(target)) return;
      if (dropdownRef.current?.contains(target)) return;
      setOpen(false);
    };

    const onScrollOrResize = (e: Event) => {
      const target = e.target as Node | null;
      if (target && dropdownRef.current?.contains(target)) return;
      updatePosition();
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setHighlightedIndex(-1);
      return;
    }
    const selIdx = filteredOptions.findIndex((o) => o.value === value && !o.disabled);
    if (selIdx >= 0) {
      setHighlightedIndex(selIdx);
    } else {
      setHighlightedIndex(findFirstEnabledIndex(filteredOptions));
    }
  }, [open, filteredOptions, value]);

  useEffect(() => {
    if (!open || highlightedIndex < 0) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightedIndex]);

  function selectOption(opt: SearchableOption) {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => findNextEnabledIndex(filteredOptions, prev < 0 ? -1 : prev, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => findNextEnabledIndex(filteredOptions, prev < 0 ? 0 : prev, -1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  }

  const showClear = Boolean(allowClear && value && !disabled);

  const dropdownNode =
    open && mounted && rect
      ? createPortal(
          <div
            ref={dropdownRef}
            onKeyDown={handleKeyDown}
            style={{
              position: 'fixed',
              top: rect.openUpward ? undefined : rect.top,
              bottom: rect.openUpward ? window.innerHeight - rect.top : undefined,
              left: rect.left,
              width: rect.width,
              zIndex: 9999,
            }}
            className="rounded-xl bg-white dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 shadow-2xl overflow-hidden"
          >
            <div className="p-2 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50/80 dark:bg-[#0D0D0D]">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 absolute left-2.5 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full rounded-lg pl-8 pr-7 py-1.5 text-sm bg-white dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border border-neutral-300 dark:border-neutral-700 placeholder:text-neutral-500 dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-2 p-0.5 rounded text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div
              id={listboxId}
              role="listbox"
              aria-labelledby={label ? labelId : undefined}
              style={{ maxHeight: Math.max(120, rect.maxHeight - 56) }}
              className="overflow-y-auto py-1"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  {emptyText}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  return (
                    <button
                      key={opt.value}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      id={`${uid}-opt-${idx}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      onMouseEnter={() => {
                        if (!opt.disabled) setHighlightedIndex(idx);
                      }}
                      onClick={() => selectOption(opt)}
                      className={cn(
                        'w-full text-left px-3 py-2 flex items-center justify-between gap-2 text-sm transition-colors',
                        opt.disabled
                          ? 'opacity-45 cursor-not-allowed text-neutral-400 dark:text-neutral-500'
                          : 'cursor-pointer hover:bg-neutral-100 dark:hover:bg-white/10',
                        isHighlighted && !opt.disabled && 'bg-neutral-100 dark:bg-white/10',
                        isSelected &&
                          'bg-[#F7F0E5] dark:bg-[#D7AF7C]/15 border-l-2 border-[#D7AF7C] font-semibold'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-neutral-900 dark:text-neutral-100">
                            {opt.label}
                          </span>
                          {opt.badge && (
                            <span className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-[#F7F0E5] text-[#7A5223] border border-[#7A5223]/25 dark:bg-[#D7AF7C]/15 dark:text-[#D7AF7C] dark:border-[#D7AF7C]/35">
                              {opt.badge}
                            </span>
                          )}
                        </div>
                        {opt.subtitle && (
                          <div className="text-[11px] text-neutral-600 dark:text-neutral-400 truncate mt-0.5">
                            {opt.subtitle}
                          </div>
                        )}
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 shrink-0 text-[#7A5223] dark:text-[#D7AF7C]" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={wrapperRef} className={cn('relative w-full', className)}>
      {label && (
        <label
          id={labelId}
          className="block text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-neutral-400 mb-1.5"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-labelledby={label ? labelId : undefined}
          aria-activedescendant={
            open && highlightedIndex >= 0 ? `${uid}-opt-${highlightedIndex}` : undefined
          }
          disabled={disabled}
          onClick={() => !disabled && setOpen((prev) => !prev)}
          onKeyDown={handleKeyDown}
          className={cn(
            'w-full min-h-[42px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-2 text-sm transition-colors',
            'bg-white dark:bg-[#141414] text-neutral-900 dark:text-neutral-100 border-neutral-300 dark:border-neutral-700',
            'focus:outline-none focus:border-[#7A5223] dark:focus:border-[#D7AF7C]',
            open && 'border-[#7A5223] dark:border-[#D7AF7C] ring-1 ring-[#D7AF7C]/40',
            disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-[#7A5223] dark:hover:border-[#D7AF7C]',
            showClear ? 'pr-14' : 'pr-9'
          )}
        >
          <span
            className={cn(
              'truncate block',
              selectedOption
                ? 'text-neutral-900 dark:text-neutral-100 font-medium'
                : 'text-neutral-500 dark:text-neutral-400'
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </button>

        {showClear && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
              setOpen(false);
              triggerRef.current?.focus();
            }}
            aria-label="Hapus pilihan"
            title="Hapus pilihan"
            className="absolute right-8 p-1 rounded text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <ChevronDown
          className={cn(
            'w-4 h-4 text-neutral-500 dark:text-neutral-400 absolute right-3 pointer-events-none transition-transform duration-150',
            open && 'rotate-180 text-[#7A5223] dark:text-[#D7AF7C]'
          )}
        />
      </div>
      {dropdownNode}
    </div>
  );
}

export default SearchableSelect;
