import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";

vi.mock("server-only", () => ({}));

// `ViewTransition` ships in the React that Next bundles for the app, not in the stable React the
// tests load. It draws no element of its own, so it stands in as a pass-through.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const ViewTransition = ({ children }: { children?: import("react").ReactNode }) => children;
  return { ...actual, default: { ...actual, ViewTransition }, ViewTransition };
});

class MockIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds: readonly number[] = [];

  constructor(private callback: IntersectionObserverCallback) {}

  observe = vi.fn((target: Element) => {
    this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this);
  });

  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords = vi.fn(() => []);
}

class MockResizeObserver implements ResizeObserver {
  observe = vi.fn();

  unobserve = vi.fn();
  disconnect = vi.fn();
}

vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);
vi.stubGlobal("ResizeObserver", MockResizeObserver);

if (typeof window === "object" && window !== null) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

if (typeof globalThis.requestIdleCallback === "undefined") {
  vi.stubGlobal("requestIdleCallback", (cb: IdleRequestCallback) => {
    const id = setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 50 }), 0);
    return id as unknown as number;
  });
  vi.stubGlobal("cancelIdleCallback", (id: number) => {
    clearTimeout(id);
  });
}

afterEach(() => {
  cleanup();
});
