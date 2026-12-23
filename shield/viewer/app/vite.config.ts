import react from "@vitejs/plugin-react";
import type { ProxyOptions } from "vite";
import { defineConfig } from "vitest/config";
import { licenses } from "./scripts/licenses";

const viewer: ProxyOptions = {
  target: "http://127.0.0.1:4747",
  // The viewer's server refuses other host names, so the proxy sends its own.
  changeOrigin: true,
  // Node holds headers back until there is a body, and an event stream may have
  // none for a while. The browser would not count it as open.
  configure: (proxy) => {
    proxy.on("proxyRes", (_answer, _request, response) =>
      queueMicrotask(() => "flushHeaders" in response && response.flushHeaders()));
  },
};

export default defineConfig({
  plugins: [react(), licenses()],
  server: { proxy: { "/api": viewer, "/files": viewer } },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    // The content security policy refuses fonts inlined as data: URLs.
    assetsInlineLimit: 0,
    // Mermaid is this large. It is loaded only when there is a diagram to draw.
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: "jsdom", globals: true, unstubGlobals: true, include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: "src/test/setup.ts",
  },
});
