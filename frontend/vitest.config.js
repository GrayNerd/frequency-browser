import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";

// Component tests use a separate config so the Wails Vite plugin (which
// regenerates bindings and serves the embedded assets) is not loaded.
export default defineConfig({
  plugins: [svelte()],
  // Resolve the client Svelte runtime (onMount/DOM) rather than the SSR build.
  resolve: {
    conditions: ["browser"],
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./test/setup.js"],
    include: ["src/**/*.{test,spec}.{js,ts}", "test/**/*.{test,spec}.{js,ts}"],
  },
});
