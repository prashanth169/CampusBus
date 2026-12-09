/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        campus: {
          navy: '#142D4E',
          'navy-dark': '#0c1d33',
          royal: '#2563EB',
          'royal-hover': '#1d4ed8',
          teal: '#0D9488',
          'teal-light': '#14b8a6',
          bg: '#F8FAFC',
          card: '#FFFFFF',
          dark: '#1E293B',
          muted: '#64748B',
          border: '#E2E8F0',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 2px 10px rgba(0, 0, 0, 0.04), 0 1px 3px rgba(0, 0, 0, 0.02)',
        card: '0 4px 20px -2px rgba(20, 45, 78, 0.06), 0 2px 6px -1px rgba(20, 45, 78, 0.04)',
        elevated: '0 10px 25px -5px rgba(20, 45, 78, 0.1), 0 8px 10px -6px rgba(20, 45, 78, 0.05)',
      },
    },
  },
  plugins: [],
};
