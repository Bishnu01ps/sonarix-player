import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        matte: "#0B0D10",
        graphite: "#151920",
        panel: "#1B212A",
        line: "#27303D",
        deckA: "#1E90FF",
        deckB: "#FF7A18",
        accent: "#00D4FF"
      }
    }
  },
  plugins: []
};

export default config;
