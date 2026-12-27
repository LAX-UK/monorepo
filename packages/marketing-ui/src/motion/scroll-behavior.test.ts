/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollBehavior } from "./scroll-behavior";

function stubOsPreference(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: query.includes("reduced-motion") ? reduced : false })),
  );
}

describe("scrollBehavior", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.reduceMotion;
  });

  it("glides when motion is allowed", () => {
    stubOsPreference(false);
    expect(scrollBehavior()).toBe("smooth");
  });

  it("jumps when the visitor prefers reduced motion", () => {
    stubOsPreference(true);
    expect(scrollBehavior()).toBe("auto");
  });

  it("follows the in-app setting over the system preference", () => {
    stubOsPreference(false);
    document.documentElement.dataset.reduceMotion = "force-reduce";
    expect(scrollBehavior()).toBe("auto");
    stubOsPreference(true);
    document.documentElement.dataset.reduceMotion = "force-allow";
    expect(scrollBehavior()).toBe("smooth");
  });

  it("jumps on the server, where there is no one to ask", () => {
    vi.stubGlobal("document", undefined);
    expect(scrollBehavior()).toBe("auto");
  });
});
