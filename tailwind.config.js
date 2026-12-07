/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        display: ['var(--font-jakarta)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
      },
      colors: {
        canvas: 'rgb(var(--c-canvas) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)',
        subtle: 'rgb(var(--c-subtle) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        ink: 'rgb(var(--c-ink) / <alpha-value>)',
        muted: 'rgb(var(--c-muted) / <alpha-value>)',
        gold: '#D7AF7C',
        'gold-light': '#E6C495',
        amberOps: {
          DEFAULT: 'rgb(var(--c-amber) / <alpha-value>)',
          bg: 'rgb(var(--c-amber-bg) / <alpha-value>)',
        },
        scanPass: {
          DEFAULT: 'rgb(var(--c-pass) / <alpha-value>)',
          bg: 'rgb(var(--c-pass-bg) / <alpha-value>)',
        },
        scanBlock: {
          DEFAULT: 'rgb(var(--c-block) / <alpha-value>)',
          bg: 'rgb(var(--c-block-bg) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
