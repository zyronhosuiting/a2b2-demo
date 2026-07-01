import type { Config } from 'tailwindcss'

// A2B2 brand tokens (source: doc/PRD.md §15). Dark "editorial" theme.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          bg: '#0b1018', // page background (near-black navy)
          surface: '#131c27', // card / panel background
          border: '#1e2d3d', // subtle borders
          text: '#f0f0f0', // primary text
          // `muted` is a derived token (not in the PRD) chosen to still clear
          // WCAG AA contrast (>= 4.5:1) against #0b1018 for secondary text.
          muted: '#9fb0c2',
          accent: '#e8b450', // gold highlight / primary accent
        },
      },
      fontFamily: {
        // Font stacks mirror the a2b2.ai site tokens. Inter is self-hosted via
        // next/font (see app/layout.tsx) and exposed as --font-inter; Georgia
        // and SF Mono are web-safe so they need no loading.
        sans: [
          'var(--font-inter)',
          '-apple-system',
          'BlinkMacSystemFont',
          'Helvetica Neue',
          'sans-serif',
        ],
        serif: ['Georgia', 'Playfair Display', 'Times New Roman', 'serif'],
        mono: ['SF Mono', 'Menlo', 'Courier New', 'monospace'],
      },
    },
  },
  plugins: [],
}

export default config
