import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3001",
      "/go": "http://localhost:3001",
      "/widget.js": "http://localhost:3001",
      "/embed": "http://localhost:3001",
    },
  },
});
