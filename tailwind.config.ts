import type { Config } from "tailwindcss";

/**
 * Taya design tokens.
 * Forest = trust and money kept straight, gold = the ₱ coin, terracotta = what you owe,
 * ivory = the warm page everything sits on.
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
        chart: { "1": "rgb(var(--chart-1) / <alpha-value>)", "2": "rgb(var(--chart-2) / <alpha-value>)" },
        white: "rgb(var(--white-default) / <alpha-value>)",
      },
      fontFamily: {
        sans: ["'Plus Jakarta Sans Variable'", "system-ui", "sans-serif"],
        display: ["'Plus Jakarta Sans Variable'", "system-ui", "sans-serif"],
      },
      borderRadius: { xl2: "1.25rem", xl3: "1.75rem" },
      boxShadow: {
        card: "var(--shadow-card)",
        lift: "var(--shadow-lift)",
      },
    },
  },
  plugins: [],
};
export default config;
