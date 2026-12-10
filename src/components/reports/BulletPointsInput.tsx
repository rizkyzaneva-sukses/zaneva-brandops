'use client';

import { useEffect, useRef, useState } from 'react';
import { List, ListOrdered, Plus, X } from 'lucide-react';
import { parseNarrativePoints, serializeNarrativePoints } from '@/lib/utils';

interface BulletPointsInputProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  defaultStyle?: 'bullet' | 'numbered';
}

export default function BulletPointsInput({
  label,
  value,
  onChange,
  placeholder = 'Tulis 1 poin singkat, lalu tekan Enter untuk poin berikutnya...',
  defaultStyle = 'bullet',
}: BulletPointsInputProps) {
  const initial = parseNarrativePoints(value);
  const [style, setStyle] = useState<'bullet' | 'numbered'>(
    initial.items.length > 0 ? initial.style : defaultStyle
  );
  const [rows, setRows] = useState<string[]>(initial.items.length > 0 ? initial.items : ['']);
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
    requestAnimationFrame(() => {
      inputRefs.current[idx]?.focus();
    });
  }

  function handleChangeRow(idx: number, text: string) {
    const next = [...rows];
    next[idx] = text;
    emit(next, style);
  }

  function handleKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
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
      return;
    }
    const next = rows.filter((_, i) => i !== idx);
    emit(next, style);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
        <label className="text-[13px] font-medium" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </label>
        <div
          className="no-print inline-flex items-center gap-0.5 p-0.5 rounded-lg border"
          style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
        >
          <button
            type="button"
            onClick={() => emit(rows, 'bullet')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors"
            style={{
              background: style === 'bullet' ? 'var(--gold-fill)' : 'transparent',
              color: style === 'bullet' ? '#0B0B0B' : 'var(--text-muted)',
            }}
            title="Mode Bullet"
          >
            <List className="w-3 h-3" />
            Bullet
          </button>
          <button
            type="button"
            onClick={() => emit(rows, 'numbered')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors"
            style={{
              background: style === 'numbered' ? 'var(--gold-fill)' : 'transparent',
              color: style === 'numbered' ? '#0B0B0B' : 'var(--text-muted)',
            }}
            title="Mode Numbering"
          >
            <ListOrdered className="w-3 h-3" />
            Angka
          </button>
        </div>
      </div>

      <div
        className="rounded-xl p-3 space-y-2 border"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border)' }}
      >
        {rows.map((row, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <span
              className="w-6 text-right font-mono text-xs font-bold shrink-0 select-none"
              style={{ color: 'var(--gold)' }}
            >
              {style === 'numbered' ? `${idx + 1}.` : '•'}
            </span>
            <input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              type="text"
              className="input !py-2 !text-[13.5px]"
              value={row}
              placeholder={idx === 0 ? placeholder : 'Tulis poin berikutnya...'}
              onChange={(e) => handleChangeRow(idx, e.target.value)}
              onKeyDown={(e) => handleKeyDown(idx, e)}
              onPaste={(e) => handlePaste(idx, e)}
            />
            <button
              type="button"
              onClick={() => handleRemoveRow(idx)}
              className="no-print w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-red-500/15"
              style={{ color: 'var(--text-muted)' }}
              title="Hapus poin"
              aria-label="Hapus poin"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        <div className="no-print flex items-center justify-between pt-1 pl-8">
          <button
            type="button"
            onClick={handleAddRow}
            className="inline-flex items-center gap-1 text-xs font-semibold transition-colors"
            style={{ color: 'var(--gold)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Poin
          </button>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Tekan Enter untuk poin baru · otomatis rapi di Slide PPT
          </span>
        </div>
      </div>
    </div>
  );
}
