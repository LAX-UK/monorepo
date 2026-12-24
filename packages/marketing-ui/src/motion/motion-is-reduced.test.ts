/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { motionIsReduced } from "./motion-is-reduced";

function stubOsPreference(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({ matches: query.includes("reduced-motion") ? reduced : false })),
  );
}

describe("motionIsReduced", () => {
  afterEach(() => {
    delete document.documentElement.dataset.reduceMotion;
    vi.unstubAllGlobals();
  });

  it("follows the OS preference without an in-app setting", () => {
    stubOsPreference(true);
    expect(motionIsReduced()).toBe(true);
    stubOsPreference(false);
    expect(motionIsReduced()).toBe(false);
  });

  it("lets the in-app setting win over the OS preference", () => {
    stubOsPreference(true);
    document.documentElement.dataset.reduceMotion = "force-allow";
    expect(motionIsReduced()).toBe(false);
    stubOsPreference(false);
    document.documentElement.dataset.reduceMotion = "force-reduce";
    expect(motionIsReduced()).toBe(true);
  });
});
