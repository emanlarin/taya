import type { Config } from "tailwindcss";

/**
 * Taya design tokens.
 * Palette is drawn from the islands: ivory banig mats, forest/rice-terrace green,
 * terracotta clay (palayok), and the gold of a Philippine sunrise.
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Palette lives in CSS variables (globals.css) so Light / Dark / System can swap it.
        ivory: { DEFAULT: "rgb(var(--ivory-default) / <alpha-value>)", "50": "rgb(var(--ivory-50) / <alpha-value>)", "100": "rgb(var(--ivory-100) / <alpha-value>)", "200": "rgb(var(--ivory-200) / <alpha-value>)", "300": "rgb(var(--ivory-300) / <alpha-value>)" },
        forest: { DEFAULT: "rgb(var(--forest-default) / <alpha-value>)", "50": "rgb(var(--forest-50) / <alpha-value>)", "100": "rgb(var(--forest-100) / <alpha-value>)", "200": "rgb(var(--forest-200) / <alpha-value>)", "300": "rgb(var(--forest-300) / <alpha-value>)", "400": "rgb(var(--forest-400) / <alpha-value>)", "500": "rgb(var(--forest-500) / <alpha-value>)", "600": "rgb(var(--forest-600) / <alpha-value>)", "700": "rgb(var(--forest-700) / <alpha-value>)", "800": "rgb(var(--forest-800) / <alpha-value>)" },
        terracotta: { DEFAULT: "rgb(var(--terracotta-default) / <alpha-value>)", "50": "rgb(var(--terracotta-50) / <alpha-value>)", "100": "rgb(var(--terracotta-100) / <alpha-value>)", "200": "rgb(var(--terracotta-200) / <alpha-value>)", "300": "rgb(var(--terracotta-300) / <alpha-value>)", "400": "rgb(var(--terracotta-400) / <alpha-value>)", "500": "rgb(var(--terracotta-500) / <alpha-value>)", "600": "rgb(var(--terracotta-600) / <alpha-value>)", "700": "rgb(var(--terracotta-700) / <alpha-value>)" },
        gold: { DEFAULT: "rgb(var(--gold-default) / <alpha-value>)", "50": "rgb(var(--gold-50) / <alpha-value>)", "100": "rgb(var(--gold-100) / <alpha-value>)", "300": "rgb(var(--gold-300) / <alpha-value>)", "500": "rgb(var(--gold-500) / <alpha-value>)", "700": "rgb(var(--gold-700) / <alpha-value>)" },
        charcoal: { DEFAULT: "rgb(var(--charcoal-default) / <alpha-value>)", "400": "rgb(var(--charcoal-400) / <alpha-value>)", "500": "rgb(var(--charcoal-500) / <alpha-value>)", "300": "rgb(var(--charcoal-300) / <alpha-value>)", "200": "rgb(var(--charcoal-200) / <alpha-value>)" },
        white: "rgb(var(--white-default) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["'Plus Jakarta Sans Variable'", "system-ui", "sans-serif"],
        display: ["'Plus Jakarta Sans Variable'", "system-ui", "sans-serif"],
      },
      borderRadius: { xl2: "1.25rem", xl3: "1.75rem" },
      boxShadow: {
        card: "0 1px 0 rgba(38,35,31,.04), 0 8px 24px -12px rgba(38,35,31,.14)",
        lift: "0 2px 0 rgba(38,35,31,.04), 0 16px 32px -14px rgba(31,77,58,.28)",
      },
    },
  },
  plugins: [],
};
export default config;
