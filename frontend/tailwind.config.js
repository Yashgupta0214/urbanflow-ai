/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        uf: {
          bg: "#0B0F14",
          surface: "#111923",
          secondary: "#17212D",
          elevated: "#1D2937",
          border: "#263241",
          text: "#F1F5F9",
          muted: "#94A3B8",
          dim: "#64748B",
          free: "#22C55E",
          moderate: "#F59E0B",
          congested: "#EF4444",
          emergency: "#3B82F6",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
