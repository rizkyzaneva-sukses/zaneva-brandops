'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  setTheme: (next: ThemePreference) => void;
  cycleTheme: () => void;
}

const STORAGE_KEY = 'zaneva_theme';

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  resolvedTheme: 'dark',
  setTheme: () => {},
  cycleTheme: () => {},
});

function resolve(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'dark') return 'dark';
  if (pref === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function applyHtmlClass(pref: ThemePreference) {
  if (typeof document === 'undefined') return;
  const r = resolve(pref);
  document.documentElement.classList.toggle('dark', r === 'dark');
  document.documentElement.classList.toggle('light', r === 'light');
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>('dark');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    const saved = (localStorage.getItem(STORAGE_KEY) || 'dark') as ThemePreference;
    const valid: ThemePreference =
      saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'dark';
    setThemeState(valid);
    setResolvedTheme(resolve(valid));
    applyHtmlClass(valid);

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSysChange = () => {
      const cur = (localStorage.getItem(STORAGE_KEY) || 'dark') as ThemePreference;
      if (cur === 'system') {
        setResolvedTheme(resolve('system'));
        applyHtmlClass('system');
      }
    };
    mq.addEventListener('change', onSysChange);
    return () => mq.removeEventListener('change', onSysChange);
  }, []);

  function setTheme(next: ThemePreference) {
    setThemeState(next);
    localStorage.setItem(STORAGE_KEY, next);
    setResolvedTheme(resolve(next));
    applyHtmlClass(next);
  }

  function cycleTheme() {
    const order: ThemePreference[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  }

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
