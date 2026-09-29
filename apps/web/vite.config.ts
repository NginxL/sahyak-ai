import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/v1": "http://localhost:8787", "/health": "http://localhost:8787", "/widget.js": "http://localhost:8787" } },
});
