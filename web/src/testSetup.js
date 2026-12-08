import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, vi } from "vitest";

// The Real-or-mock modal remembers a dismissal in sessionStorage: every test starts as a fresh browser session.
afterEach(() => { try { sessionStorage.clear(); } catch { /* none */ } });

// React Flow measures the DOM; jsdom has no layout, so give it the few browser APIs it reads.
class RO { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = globalThis.ResizeObserver || RO;
globalThis.DOMMatrixReadOnly = globalThis.DOMMatrixReadOnly || class { constructor() { this.m22 = 1; } };
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get() { return 200; } },
  offsetHeight: { configurable: true, get() { return 80; } },
});

// Legacy suites start on details; the pinned consumer suites exercise the kit's consumer default.
beforeEach(() => {
  if (/\/agent-run\/consumer(?:Story)?\.test\.jsx$/.test(expect.getState().testPath || "")) import.meta.env.VITE_START_VIEW = "";
});

// jsdom has no scrolling/layout implementation. Supply native methods and make vi.spyOn(window,
// "scrollBy") observe calls through the actual jsdom function (not just Node's stubbed global).
beforeEach(() => {
  const scrollTo = vi.fn();
  const scrollBy = vi.fn();
  vi.stubGlobal("scrollTo", scrollTo);
  vi.stubGlobal("scrollBy", scrollBy);
  if (typeof window !== "undefined") {
    window.scrollTo = scrollTo;
    window.scrollBy = scrollBy;
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = vi.fn();
});

// Some Node versions expose a half-working global localStorage that shadows jsdom's; use a plain in-memory one.
if (typeof globalThis.localStorage?.clear !== "function") {
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() },
  });
}
