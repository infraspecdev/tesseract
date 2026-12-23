import react from "@vitejs/plugin-react";
import type { Plugin, ProxyOptions, Rollup } from "vite";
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

/** Puts the libraries that the app loads at once in a file of their own. Mermaid's files
 * use some of them. If those were in the app's file, every change to the app would
 * rename all of Mermaid's files too. What only Mermaid uses stays with Mermaid. */
const libraryChunk: Rollup.GetManualChunk = (id, { getModuleInfo }) => {
  const isLibrary = id.startsWith("\0") || id.includes("/node_modules/");
  if (!isLibrary || /\.css($|\?)/.test(id)) return undefined;
  // Follows static imports only, so not the import() that loads Mermaid.
  const seen = new Set([id]);
  for (const one of seen) {
    const { isEntry, importers } = getModuleInfo(one)!;
    if (isEntry) return "vendor";
    importers.forEach((importer) => seen.add(importer));
  }
  return undefined;
};

/** Fails the build if a change to the app would rename more than the app's own file. */
const onlyEntryChanges: Plugin = {
  name: "only-entry-changes",
  generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
    const entries = chunks.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName);
    for (const { fileName, imports, dynamicImports } of chunks) {
      const entry = [...imports, ...dynamicImports].find((name) => entries.includes(name));
      if (entry) {
        this.error(`${fileName} imports the app's own file, ${entry}, so each change to the app would `
          + "rename it too. Move what they share to the vendor chunk, in vite.config.ts.");
      }
    }
  },
};

export default defineConfig({
  plugins: [react(), licenses(), onlyEntryChanges],
  server: { proxy: { "/api": viewer, "/files": viewer } },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    // The content security policy refuses fonts inlined as data: URLs.
    assetsInlineLimit: 0,
    // Mermaid is this large. It is loaded only when there is a diagram to draw.
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: libraryChunk } },
  },
  test: {
    environment: "jsdom", globals: true, unstubGlobals: true, include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: "src/test/setup.ts",
  },
});
