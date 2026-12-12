'use client';

import { useEffect, useRef, useState } from 'react';
import { Bold, List, ListOrdered, Plus, X } from 'lucide-react';
import { cn, parseNarrativePoints, serializeNarrativePoints } from '@/lib/utils';

const QUICK_TAGS = ['[Keputusan]', '[Arahan Owner]', '[Tindak Lanjut]'] as const;

interface BulletPointsInputProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  defaultStyle?: 'bullet' | 'numbered';
  compact?: boolean;
  darkSurface?: boolean;
  enableRichTools?: boolean;
  maxRowsHeightClass?: string;
  rowsContainerClass?: string;
}

export default function BulletPointsInput({
  label,
  value,
  onChange,
  placeholder = 'Tulis 1 poin singkat, lalu tekan Enter untuk poin berikutnya...',
  defaultStyle = 'bullet',
  compact = false,
  darkSurface = false,
  enableRichTools = false,
  maxRowsHeightClass,
  rowsContainerClass,
}: BulletPointsInputProps) {
  const initial = parseNarrativePoints(value);
  const [style, setStyle] = useState<'bullet' | 'numbered'>(
    initial.items.length > 0 ? initial.style : defaultStyle
  );
  const [rows, setRows] = useState<string[]>(initial.items.length > 0 ? initial.items : ['']);
  const [activeRowIdx, setActiveRowIdx] = useState<number>(0);
  const lastSerializedRef = useRef<string>(value || '');
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Re-sync when value changes externally (e.g. switching report / hydrating edit form)
  useEffect(() => {
    const incoming = value || '';
    if (incoming === lastSerializedRef.current) return;
    lastSerializedRef.current = incoming;
    const parsed = parseNarrativePoints(incoming);
    if (parsed.items.length > 0) {
      setStyle(parsed.style);
      setRows(parsed.items);
    } else {
      setStyle(defaultStyle);
      setRows(['']);
    }
  }, [value, defaultStyle]);

  function emit(nextRows: string[], nextStyle: 'bullet' | 'numbered') {
    setRows(nextRows);
    setStyle(nextStyle);
    const serialized = serializeNarrativePoints(nextRows, nextStyle);
    lastSerializedRef.current = serialized;
    onChange(serialized);
  }

  function focusIndex(idx: number) {
    setActiveRowIdx(idx);
    requestAnimationFrame(() => {
      inputRefs.current[idx]?.focus();
    });
  }

  function focusSelection(idx: number, start: number, end: number) {
    setActiveRowIdx(idx);
    requestAnimationFrame(() => {
      const el = inputRefs.current[idx];
      if (!el) return;
      el.focus();
      el.setSelectionRange(start, end);
    });
  }

  function getSafeActiveIdx() {
    return Math.min(Math.max(activeRowIdx, 0), Math.max(rows.length - 1, 0));
  }

  function handleBoldActiveRow() {
    const idx = getSafeActiveIdx();
    const current = rows[idx] ?? '';
    const el = inputRefs.current[idx];
    const selStart = el?.selectionStart ?? null;
    const selEnd = el?.selectionEnd ?? null;

    const updateRow = (nextText: string, nextSelStart: number, nextSelEnd: number) => {
      const next = [...rows];
      next[idx] = nextText;
      emit(next, style);
      focusSelection(idx, nextSelStart, nextSelEnd);
    };

    if (selStart !== null && selEnd !== null && selEnd > selStart) {
      const selected = current.slice(selStart, selEnd);
      if (selected.startsWith('**') && selected.endsWith('**') && selected.length > 4) {
        const inner = selected.slice(2, -2);
        updateRow(current.slice(0, selStart) + inner + current.slice(selEnd), selStart, selStart + inner.length);
        return;
      }
      if (
        selStart >= 2 &&
        current.slice(selStart - 2, selStart) === '**' &&
        current.slice(selEnd, selEnd + 2) === '**'
      ) {
        updateRow(
          current.slice(0, selStart - 2) + selected + current.slice(selEnd + 2),
          selStart - 2,
          selEnd - 2
        );
        return;
      }
      updateRow(current.slice(0, selStart) + `**${selected}**` + current.slice(selEnd), selStart + 2, selEnd + 2);
      return;
    }

    if (!current.trim()) {
      updateRow('****', 2, 2);
      return;
    }

    const pos = selStart ?? current.length;
    const hasWordCharAtCursor =
      (pos < current.length && !/\s/.test(current[pos])) || (pos > 0 && !/\s/.test(current[pos - 1]));

    if (hasWordCharAtCursor) {
      let wordStart = pos;
      let wordEnd = pos;
      while (wordStart > 0 && !/\s/.test(current[wordStart - 1])) wordStart--;
      while (wordEnd < current.length && !/\s/.test(current[wordEnd])) wordEnd++;
      if (wordEnd > wordStart) {
        const word = current.slice(wordStart, wordEnd);
        if (word.startsWith('**') && word.endsWith('**') && word.length > 4) {
          const inner = word.slice(2, -2);
          updateRow(current.slice(0, wordStart) + inner + current.slice(wordEnd), wordStart, wordStart + inner.length);
          return;
        }
        updateRow(current.slice(0, wordStart) + `**${word}**` + current.slice(wordEnd), wordStart + 2, wordEnd + 2);
        return;
      }
    }

    // Fallback: wrap/unwrap the whole line (preserving leading quick-tag if present)
    const trimmed = current.trim();
    const matchedTag = QUICK_TAGS.find((tag) => trimmed === tag || trimmed.startsWith(`${tag} `));
    const prefix = matchedTag ? `${matchedTag} ` : '';
    const body = matchedTag ? trimmed.slice(matchedTag.length).trim() : trimmed;
    if (!body) {
      updateRow(`${prefix}****`, prefix.length + 2, prefix.length + 2);
      return;
    }
    if (body.startsWith('**') && body.endsWith('**') && body.length > 4) {
      const inner = body.slice(2, -2);
      updateRow(`${prefix}${inner}`, prefix.length, prefix.length + inner.length);
      return;
    }
    updateRow(`${prefix}**${body}**`, prefix.length + 2, prefix.length + 2 + body.length);
  }

  function handleToggleTag(tag: (typeof QUICK_TAGS)[number]) {
    const idx = getSafeActiveIdx();
    const current = rows[idx] ?? '';
    const trimmedStart = current.trimStart();
    const matchedTag = QUICK_TAGS.find((t) => trimmedStart === t || trimmedStart.startsWith(`${t} `));

    let nextText = '';
    if (matchedTag === tag) {
      nextText = trimmedStart.slice(tag.length).replace(/^\s+/, '');
    } else if (matchedTag) {
      const rest = trimmedStart.slice(matchedTag.length).replace(/^\s+/, '');
      nextText = `${tag} ${rest}`;
    } else {
      nextText = trimmedStart ? `${tag} ${trimmedStart}` : `${tag} `;
    }

    const next = [...rows];
    next[idx] = nextText;
    emit(next, style);
    focusSelection(idx, nextText.length, nextText.length);
  }

  function handleChangeRow(idx: number, text: string) {
    const next = [...rows];
    next[idx] = text;
    emit(next, style);
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && enableRichTools) {
      e.preventDefault();
      setActiveRowIdx(idx);
      handleBoldActiveRow();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const next = [...rows];
      next.splice(idx + 1, 0, '');
      emit(next, style);
      focusIndex(idx + 1);
    } else if (e.key === 'Backspace' && rows[idx] === '' && rows.length > 1) {
      e.preventDefault();
      const next = rows.filter((_, i) => i !== idx);
      emit(next, style);
      focusIndex(Math.max(0, idx - 1));
    }
  }

  function handlePaste(idx: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text');
    if (!pasted.includes('\n')) return;
    e.preventDefault();
    const lines = pasted
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.replace(/^(?:[-*•–—]\s+|\d+[\.)]\s+)/, '').trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const next = [...rows];
    const currentText = next[idx].trim();
    if (currentText) {
      next.splice(idx + 1, 0, ...lines);
      emit(next, style);
      focusIndex(idx + lines.length);
    } else {
      next.splice(idx, 1, ...lines);
      emit(next, style);
      focusIndex(idx + lines.length - 1);
    }
  }

  function handleAddRow() {
    const next = [...rows, ''];
    emit(next, style);
    focusIndex(next.length - 1);
  }

  function handleRemoveRow(idx: number) {
    if (rows.length <= 1) {
      emit([''], style);
      focusIndex(0);
      return;
    }
    const next = rows.filter((_, i) => i !== idx);
    emit(next, style);
    setActiveRowIdx((prev) => Math.min(prev, Math.max(next.length - 1, 0)));
  }

  const safeActiveIdx = getSafeActiveIdx();
  const activeRowTrimmed = (rows[safeActiveIdx] ?? '').trimStart();

  return (
    <div>
      <div className={cn('flex items-center justify-between gap-2 flex-wrap', compact ? 'mb-1.5' : 'mb-2')}>
        <label
          className={cn(
            'font-medium',
            compact ? 'text-xs' : 'text-[13px]',
            darkSurface ? 'text-neutral-200' : ''
          )}
          style={darkSurface ? undefined : { color: 'var(--text-secondary)' }}
        >
          {label}
        </label>
        <div
          className={cn(
            'no-print inline-flex items-center gap-0.5 p-0.5 rounded-lg border',
            darkSurface ? 'bg-[#1A1A1A] border-white/15' : ''
          )}
          style={darkSurface ? undefined : { background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => emit(rows, 'bullet')}
            className={cn(
              'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors',
              darkSurface && style !== 'bullet' && 'text-neutral-400 hover:text-neutral-200'
            )}
            style={{
              background: style === 'bullet' ? (darkSurface ? '#D7AF7C' : 'var(--gold-fill)') : 'transparent',
              color: style === 'bullet' ? '#0B0B0B' : darkSurface ? undefined : 'var(--text-muted)',
            }}
            title="Mode Bullet"
          >
            <List className="w-3 h-3" />
            Bullet
          </button>
          <button
            type="button"
            onClick={() => emit(rows, 'numbered')}
            className={cn(
              'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors',
              darkSurface && style !== 'numbered' && 'text-neutral-400 hover:text-neutral-200'
            )}
            style={{
              background: style === 'numbered' ? (darkSurface ? '#D7AF7C' : 'var(--gold-fill)') : 'transparent',
              color: style === 'numbered' ? '#0B0B0B' : darkSurface ? undefined : 'var(--text-muted)',
            }}
            title="Mode Numbering"
          >
            <ListOrdered className="w-3 h-3" />
            Angka
          </button>
        </div>
      </div>

      {enableRichTools && (
        <div
          className={cn(
            'no-print flex items-center gap-1.5 flex-wrap rounded-lg border px-2 py-1.5 mb-2',
            darkSurface
              ? 'bg-[#1A1A1A] border-white/15 text-neutral-200'
              : 'bg-neutral-50 dark:bg-[#1A1A1A] border-neutral-200 dark:border-white/15 text-neutral-800 dark:text-neutral-200'
          )}
        >
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleBoldActiveRow}
            className={cn(
              'inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold border transition-colors',
              darkSurface
                ? 'bg-white/10 border-white/20 text-white hover:bg-[#D7AF7C] hover:text-[#0B0B0B] hover:border-[#D7AF7C]'
                : 'bg-white dark:bg-white/10 border-neutral-300 dark:border-white/20 text-neutral-900 dark:text-white hover:bg-[#D7AF7C] hover:text-[#0B0B0B]'
            )}
            title="Bold teks terpilih atau kata aktif (**teks**) · Ctrl+B"
            aria-label="Bold teks aktif"
          >
            <Bold className="w-3 h-3" />
            <span>B</span>
          </button>

          <span
            className={cn(
              'h-4 w-px mx-0.5',
              darkSurface ? 'bg-white/15' : 'bg-neutral-300 dark:bg-white/15'
            )}
          />

          {QUICK_TAGS.map((tag) => {
            const isTagActive = activeRowTrimmed === tag || activeRowTrimmed.startsWith(`${tag} `);
            return (
              <button
                key={tag}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleToggleTag(tag)}
                className={cn(
                  'px-2 py-1 rounded-md text-[11px] font-mono font-semibold border transition-colors',
                  isTagActive
                    ? 'bg-[#D7AF7C]/20 text-[#E6C495] border-[#D7AF7C]/60'
                    : darkSurface
                      ? 'bg-white/5 text-neutral-300 border-white/15 hover:bg-white/10 hover:text-white'
                      : 'bg-white dark:bg-white/5 text-neutral-700 dark:text-neutral-300 border-neutral-300 dark:border-white/15 hover:bg-neutral-100 dark:hover:bg-white/10'
                )}
                title={`Sematkan / hapus tag ${tag} pada baris aktif (#${safeActiveIdx + 1})`}
              >
                {tag}
              </button>
            );
          })}
        </div>
      )}

      <div
        className={cn(
          'rounded-xl border',
          compact ? 'p-2.5 space-y-1.5' : 'p-3 space-y-2',
          darkSurface && 'bg-[#141414] border-white/15',
          maxRowsHeightClass && `${maxRowsHeightClass} overflow-y-auto`,
          rowsContainerClass
        )}
        style={darkSurface ? undefined : { background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        {rows.map((row, idx) => (
          <div key={idx} className={cn('flex items-center', compact ? 'gap-1.5' : 'gap-2')}>
            <span
              className={cn(
                'text-right font-mono text-xs font-bold shrink-0 select-none',
                compact ? 'w-5' : 'w-6',
                darkSurface && 'text-[#D7AF7C]'
              )}
              style={darkSurface ? undefined : { color: 'var(--gold)' }}
            >
              {style === 'numbered' ? `${idx + 1}.` : '•'}
            </span>
            <input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              className={
                darkSurface
                  ? cn(
                      'w-full rounded-lg border border-white/15 bg-[#0D0D0D] text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:border-[#D7AF7C] transition-colors',
                      compact ? 'px-2.5 py-1.5 text-[13px]' : 'px-3 py-2 text-[13.5px]'
                    )
                  : cn('input', compact ? '!py-1.5 !text-[13px]' : '!py-2 !text-[13.5px]')
              }
              value={row}
              placeholder={idx === 0 ? placeholder : 'Tulis poin berikutnya...'}
              onFocus={() => setActiveRowIdx(idx)}
              onChange={(e) => handleChangeRow(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={(e) => handlePaste(idx, e)}
            />
            <button
              type="button"
              onClick={() => handleRemoveRow(idx)}
              className={cn(
                'no-print rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-red-500/15',
                compact ? 'w-7 h-7' : 'w-8 h-8',
                darkSurface ? 'text-neutral-400 hover:text-red-300' : ''
              )}
              style={darkSurface ? undefined : { color: 'var(--text-muted)' }}
              title="Hapus poin"
              aria-label="Hapus poin"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        <div className={cn('no-print flex items-center justify-between gap-2 pt-1', compact ? 'pl-6' : 'pl-8')}>
          <button
            type="button"
            onClick={handleAddRow}
            className={cn(
              'inline-flex items-center gap-1 text-xs font-semibold transition-colors',
              darkSurface && 'text-[#D7AF7C] hover:text-[#E6C495]'
            )}
            style={darkSurface ? undefined : { color: 'var(--gold)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Poin
          </button>
          <span
            className={cn('text-[11px]', darkSurface && 'text-neutral-400', compact && 'hidden sm:inline')}
            style={darkSurface ? undefined : { color: 'var(--text-muted)' }}
          >
            {enableRichTools ? 'Enter poin baru · **bold** didukung' : 'Tekan Enter untuk poin baru · otomatis rapi di Slide PPT'}
          </span>
        </div>
      </div>
    </div>
  );
}
