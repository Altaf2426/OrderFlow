/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      colors: {
        ink: { DEFAULT: '#14212b', soft: '#42525f', faint: '#6b7a86' },
        paper: { DEFAULT: '#f5f7f8', raised: '#ffffff', sunk: '#eaeff1' },
        line: { DEFAULT: '#dde3e7', strong: '#bcc7ce' },
        brand: { DEFAULT: '#0c6a66', dark: '#08514e', tint: '#e2f2f0' },
        warn: { DEFAULT: '#a85d00', tint: '#fdf0dc' },
        danger: { DEFAULT: '#b42318', tint: '#fdeceb' },
        good: { DEFAULT: '#0b7a4b', tint: '#e0f4ea' },
      },
      boxShadow: { raised: '0 1px 2px rgba(20,33,43,.06), 0 4px 12px -4px rgba(20,33,43,.10)' },
    },
  },
  plugins: [],
};
