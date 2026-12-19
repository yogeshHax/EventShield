/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        charcoal: '#171918',
        graphite: '#202522',
        elev: '#262b28',
        ivory: '#F1EEE6',
        cream: '#E9E5DA',
        paper: '#F4F0E8',
        stone: '#A6A398',
        ink: '#171918',
        copper: '#C8794D',
        sage: '#718477',
        amber: '#C9A45C',
        brick: '#B5544B',
        // legacy aliases kept for existing utility names
        obsidian: '#171918',
        'surface-2': '#202522',
        muted: '#A6A398',
        orange: { signal: '#C8794D', hover: '#D68A5E' },
        teal: { ops: '#718477', deep: '#56675c' },
        warn: '#C9A45C',
        crit: '#B5544B',
      },
      fontFamily: {
        display: ['"Instrument Serif"', 'Georgia', 'serif'],
        sans: ['Manrope', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 10px 30px rgba(10,12,11,0.35)',
        elevated: '0 18px 44px rgba(10,12,11,0.45)',
      },
    },
  },
  plugins: [],
};
