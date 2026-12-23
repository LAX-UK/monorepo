import "@auction/shop-contracts";
import { vi } from "vitest";

if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver;
}

if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
}

// jsdom does not implement form.requestSubmit() (browsers do). Dispatch the submit event the
// way a browser does, so product code that calls it runs under test without a "not implemented" error.
if (typeof HTMLFormElement !== "undefined") {
  HTMLFormElement.prototype.requestSubmit = function requestSubmit(submitter?: HTMLElement | null) {
    const event = new Event("submit", { bubbles: true, cancelable: true });
    if (submitter) Object.defineProperty(event, "submitter", { value: submitter });
    // The submit event is dispatched; jsdom cannot navigate, so the default action is not run.
    this.dispatchEvent(event);
  };
}
