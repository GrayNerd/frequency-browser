import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/svelte";
import { afterEach, vi } from "vitest";

// Reusable module mocks for Svelte component tests. The Wails runtime and
// generated bindings are replaced with controllable in-memory state, and the
// Tabulator library is replaced with a small API-compatible fake.
vi.mock("@wailsio/runtime", () => import("./mocks/wailsRuntime.js"));
vi.mock("../bindings/frequency-browser/app", () =>
  import("./mocks/wailsBindings.js"),
);
vi.mock("tabulator-tables", () => import("./mocks/tabulator.js"));

afterEach(() => {
  cleanup();
});

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  });
}

if (!window.requestAnimationFrame) {
  window.requestAnimationFrame = (callback) =>
    setTimeout(() => callback(performance.now()), 0);
  window.cancelAnimationFrame = (id) => clearTimeout(id);
}

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
