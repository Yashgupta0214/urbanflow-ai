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
          bg: "var(--uf-bg)",
          surface: "var(--uf-surface)",
          secondary: "var(--uf-secondary)",
          elevated: "var(--uf-elevated)",
          border: "var(--uf-border)",
          text: "var(--uf-text)",
          muted: "var(--uf-muted)",
          dim: "var(--uf-dim)",
          free: "#30D158",
          moderate: "#FFD60A",
          congested: "#FF453A",
          emergency: "#34D399",
        },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        map: "0 12px 32px -8px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.08)",
        pill: "0 8px 24px -6px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 255, 255, 0.09)",
      },
    },
  },
  plugins: [],
};
