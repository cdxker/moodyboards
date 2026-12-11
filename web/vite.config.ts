import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The Node server (server.mjs, :5230) owns the API, media and MCP. In dev, Vite serves the app and forwards the rest.
const API = process.env.MOODY_API || "http://127.0.0.1:5230";
const proxied = ["/api", "/thumb", "/file", "/audio", "/email", "/exports", "/print", "/mcp"];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: { port: 5231, proxy: Object.fromEntries(proxied.map((p) => [p, API])) },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Two pages: the app, and the design system on its own (published by design-site.sh).
    rollupOptions: { input: { main: path.resolve(import.meta.dirname, "index.html"), design: path.resolve(import.meta.dirname, "design.html") } },
  },
});
