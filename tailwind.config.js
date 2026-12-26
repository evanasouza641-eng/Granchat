/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#17211d',
        muted: '#87928c',
        canvas: '#f5f7f5',
        line: '#e9eeea',
        green: {
          50: '#effaf4',
          100: '#d8f3e3',
          500: '#2f9e68',
          600: '#238354',
          700: '#1b6843',
        },
      },
      boxShadow: {
        panel: '0 24px 80px rgba(27, 49, 38, 0.10)',
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
