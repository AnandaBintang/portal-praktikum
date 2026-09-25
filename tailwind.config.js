/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        crimson: {
          DEFAULT: "#8a0b26",
          hover: "#70091f",
          active: "#5b0618",
          light: "#fdf2f4",
          border: "#fecdd3",
        },
        surface: "#ffffff",
        canvas: "#f1f5f9",
        border: "#e2e8f0",
      },
      fontFamily: {
        sans: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
