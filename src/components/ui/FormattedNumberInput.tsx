'use client';

import React, { useRef, useState } from 'react';
import { formatIdInput, formatIntThousands, parseNum } from '@/lib/utils';

interface FormattedNumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string | number;
  onValueChange: (canonicalValue: string, numericValue: number) => void;
  allowDecimal?: boolean;
}

function toEditableDecimal(val: string | number): string {
  if (val === '' || val === null || val === undefined) return '';
  const num = typeof val === 'number' ? val : parseNum(val);
  if (isNaN(num)) return '';
  return String(num).replace('.', ',');
}

function parseEditableDecimal(raw: string): { canonical: string; num: number } {
  const trimmed = raw.trim().replace(/\s/g, '');
  if (!trimmed) return { canonical: '', num: 0 };

  let normalized = trimmed;
  if (trimmed.includes(',')) {
    // Indonesian decimal: dots are thousands, comma is decimal
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if ((trimmed.match(/\./g) || []).length > 1) {
    // Multiple dots: thousand separators (e.g. 1.000.000)
    normalized = trimmed.replace(/\./g, '');
  } else {
    // 0 or 1 dot while typing decimal input: treat dot as decimal point (e.g. 3.5)
    normalized = trimmed;
  }

  const num = parseFloat(normalized);
  if (isNaN(num)) return { canonical: '', num: 0 };
  return { canonical: String(num), num };
}

function extractIntegerDigits(val: string | number): string {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (isNaN(val)) return '';
    return String(Math.max(0, Math.round(val)));
  }
  const trimmed = String(val).trim();
  if (!trimmed) return '';
  // If already a plain integer string, keep digits directly to preserve large numbers
  if (/^\d+$/.test(trimmed)) {
    return trimmed.replace(/^0+(?=\d)/, '');
  }
  const num = parseNum(trimmed);
  if (isNaN(num)) return '';
  return String(Math.max(0, Math.round(num)));
}

export default function FormattedNumberInput({
  value,
  onValueChange,
  allowDecimal = false,
  onFocus,
  onBlur,
  readOnly,
  disabled,
  style,
  ...rest
}: FormattedNumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [rawDecimal, setRawDecimal] = useState('');
  const [clearedZero, setClearedZero] = useState(false);

  const intDigits = !allowDecimal ? extractIntegerDigits(value) : '';
  const displayValue = allowDecimal
    ? isFocused
      ? rawDecimal
      : formatIdInput(value)
    : clearedZero && (intDigits === '' || intDigits === '0')
      ? ''
      : formatIntThousands(intDigits);

  function handleFocus(e: React.FocusEvent<HTMLInputElement>) {
    setIsFocused(true);
    setClearedZero(false);
    if (allowDecimal) {
      setRawDecimal(toEditableDecimal(value));
    }
    onFocus?.(e);
  }

  function handleBlur(e: React.FocusEvent<HTMLInputElement>) {
    setIsFocused(false);
    setClearedZero(false);
    onBlur?.(e);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    if (readOnly || disabled) return;
    const raw = e.target.value;

    if (!allowDecimal) {
      const caret = e.target.selectionStart ?? raw.length;
      const digitsBeforeCaret = raw.slice(0, caret).replace(/\D/g, '').length;

      const cleaned = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      setClearedZero(cleaned === '');
      onValueChange(cleaned, cleaned ? Number(cleaned) : 0);

      const formatted = formatIntThousands(cleaned);
      requestAnimationFrame(() => {
        const el = inputRef.current;
        if (!el || document.activeElement !== el) return;
        let seenDigits = 0;
        let nextPos = formatted.length;
        if (digitsBeforeCaret === 0) {
          nextPos = 0;
        } else {
          for (let i = 0; i < formatted.length; i++) {
            if (/\d/.test(formatted[i])) {
              seenDigits++;
              if (seenDigits === digitsBeforeCaret) {
                nextPos = i + 1;
                break;
              }
            }
          }
        }
        el.setSelectionRange(nextPos, nextPos);
      });
      return;
    }

    // Decimal mode: let user type freely (digits, comma, dot) without losing trailing separator
    if (raw !== '' && !/^[\d.,\s]*$/.test(raw)) return;
    setRawDecimal(raw);
    const { canonical, num } = parseEditableDecimal(raw);
    onValueChange(canonical, num);
  }

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      value={displayValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      readOnly={readOnly}
      disabled={disabled}
      style={{ fontVariantNumeric: 'tabular-nums', ...style }}
      {...rest}
    />
  );
}
