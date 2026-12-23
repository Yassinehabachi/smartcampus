/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '2rem' },
    extend: {
      colors: {
        border: 'hsl(var(--border))', input: 'hsl(var(--input))', ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))', foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          hover: 'hsl(var(--primary-hover))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: { DEFAULT: 'hsl(var(--secondary))', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        'muted-soft': 'hsl(var(--muted-soft))',
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
        success: 'hsl(var(--success))',
        warning: 'hsl(var(--warning))',
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        ink: '#111111',
      },
      borderRadius: {
        sm: '6px', md: '8px', lg: '12px', xl: '12px', '2xl': '16px',
      },
      boxShadow: {
        // Cal.com keeps elevation almost flat: one hairline shadow for raised pills only.
        pill: '0 1px 2px rgba(0, 0, 0, 0.06)',
        card: '0 1px 2px rgba(0, 0, 0, 0.04)',
      },
      letterSpacing: { display: '-0.02em', headline: '-0.03em' },
    },
  },
  plugins: [],
};
