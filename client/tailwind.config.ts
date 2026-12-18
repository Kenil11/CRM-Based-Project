import type { Config } from 'tailwindcss'

export default {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'hsl(var(--canvas))',
        panel: 'hsl(var(--panel))',
        ink: 'hsl(var(--ink))',
        muted: 'hsl(var(--muted))',
        line: 'hsl(var(--line))',
        brand: { DEFAULT: 'hsl(var(--brand))', contrast: 'hsl(var(--brand-contrast))', soft: 'hsl(var(--brand-soft))' },
        danger: 'hsl(var(--danger))'
      },
      boxShadow: { panel: '0 1px 2px rgb(15 23 42 / .05), 0 12px 40px rgb(15 23 42 / .08)', page: '0 12px 36px rgb(15 23 42 / .11)' },
      borderRadius: { xl: '1rem', '2xl': '1.35rem' },
      keyframes: { shimmer: { '100%': { transform: 'translateX(100%)' } } },
      animation: { shimmer: 'shimmer 1.5s infinite' }
    }
  },
  plugins: []
} satisfies Config
