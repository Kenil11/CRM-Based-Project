import type { Config } from 'tailwindcss'

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        folder: 'hsl(var(--folder))',
        canvas: 'hsl(var(--canvas))',
        panel: 'hsl(var(--panel))',
        ink: 'hsl(var(--ink))',
        muted: 'hsl(var(--muted))',
        line: 'hsl(var(--line))',
        brand: { DEFAULT: 'hsl(var(--brand))', contrast: 'hsl(var(--brand-contrast))', soft: 'hsl(var(--brand-soft))' },
        danger: 'hsl(var(--danger))'
      },
      fontFamily: {
        sans: ['Onest Variable', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Gabarito Variable', 'Onest Variable', 'ui-sans-serif', 'sans-serif']
      },
      boxShadow: { float: '0 2px 4px rgb(38 22 96 / .06), 0 16px 44px rgb(38 22 96 / .16)', page: '0 6px 22px rgb(38 22 96 / .14)' },
      borderRadius: { xl: '1rem', '2xl': '1.35rem' },
      keyframes: { shimmer: { '100%': { transform: 'translateX(100%)' } } },
      animation: { shimmer: 'shimmer 1.5s infinite' }
    }
  },
  plugins: []
} satisfies Config
