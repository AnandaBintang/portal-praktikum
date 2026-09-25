/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: "#090d16",
        surface: "#0f172a",
        card: "#1e293b",
        "card-hover": "#243247",
        dim: "#334155",
        subtle: "#64748b",
        primary: "#38bdf8", // Sky / Cyan
        accent: "#10b981",  // Emerald
        warn: "#f59e0b",    // Amber
        danger: "#f43f5e",  // Rose
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
