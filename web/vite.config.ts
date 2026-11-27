import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Dev server proxies the existing FastAPI endpoints (run uvicorn on :8000).
const api = "http://127.0.0.1:8000";
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: { "/predict": api, "/info": api, "/health": api } },
  build: { chunkSizeWarningLimit: 900 },
});
