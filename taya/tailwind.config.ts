import type { Config } from "tailwindcss";

/**
 * Taya design tokens.
 * Palette is drawn from the islands: ivory banig mats, forest/rice-terrace green,
 * terracotta clay (palayok), and the gold of a Philippine sunrise.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: { DEFAULT: "#FAF6EC", 50: "#FDFBF6", 100: "#FAF6EC", 200: "#F2EBD9", 300: "#E6DCC2" },
        forest: {
          DEFAULT: "#1F4D3A",
          50: "#EAF1EC", 100: "#D3E3D9", 200: "#A7C7B3", 300: "#6FA086",
          400: "#3F7A5F", 500: "#1F4D3A", 600: "#183E2E", 700: "#122F23", 800: "#0C2018",
        },
        terracotta: {
          DEFAULT: "#C4553A",
          50: "#FBEDE8", 100: "#F5D5CA", 200: "#E9A998", 300: "#DC7D63",
          400: "#CF6648", 500: "#C4553A", 600: "#A44329", 700: "#7F331F",
        },
        gold: { DEFAULT: "#E3B341", 50: "#FDF6E1", 100: "#F9E8B4", 300: "#EDC96A", 500: "#E3B341", 700: "#A8801A" },
        charcoal: { DEFAULT: "#26231F", 400: "#6B655B", 500: "#4B463F", 300: "#9A9387", 200: "#C9C2B3" },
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
