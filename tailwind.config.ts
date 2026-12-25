import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/types/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'sans-serif'],
        serif: ['var(--font-serif)', 'Georgia', 'serif'],
      },
      colors: {
        simmerly: {
          bg: '#FAF8F5',
          card: '#FFFFFF',
          accent: '#E85D2A',
          accentHover: '#D14B1A',
          sage: '#3D6B59',
          ink: '#1C1917',
          muted: '#78716C',
          border: '#E7E5E4',
        },
      },
      boxShadow: {
        card: '0 2px 14px rgba(28, 25, 23, 0.06)',
        cardHover: '0 10px 28px rgba(28, 25, 23, 0.11)',
        sheet: '0 -8px 36px rgba(28, 25, 23, 0.16)',
      },
    },
  },
  plugins: [],
};

export default config;
