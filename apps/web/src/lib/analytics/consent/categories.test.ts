import { afterEach, describe, expect, it, vi } from "vitest";
import {
  acceptAllPrefs,
  conversionAllowed,
  gtmAllowed,
  shouldAskAboutMarketing,
} from "./categories";

const choice = (analytics: boolean, marketing: boolean, marketingOffered?: true) => ({
  analytics,
  marketing,
  ...(marketingOffered ? { marketingOffered } : {}),
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("gtmAllowed", () => {
  it.each([
    ["no choice yet", null, false],
    ["neither", choice(false, false), false],
    ["analytics only", choice(true, false), true],
    ["marketing only", choice(false, true), true],
    ["both", choice(true, true), true],
  ])("%s", (_name, value, expected) => {
    expect(gtmAllowed(value)).toBe(expected);
  });
});

describe("acceptAllPrefs", () => {
  it("grants marketing too when the flag is on", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(acceptAllPrefs()).toEqual({ analytics: true, marketing: true });
  });

  it("grants analytics only when the flag is off", () => {
    expect(acceptAllPrefs()).toEqual({ analytics: true, marketing: false });
  });
});

describe("conversionAllowed", () => {
  it.each([
    ["no choice yet", null, false],
    ["neither", choice(false, false), false],
    ["analytics only", choice(true, false), false],
    ["marketing only", choice(false, true), true],
    ["both", choice(true, true), true],
  ])("flag on: %s", (_name, value, expected) => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(conversionAllowed(value)).toBe(expected);
  });

  it("flag off: marketing is never granted, so nothing is allowed", () => {
    expect(conversionAllowed(choice(true, false))).toBe(false);
    expect(conversionAllowed(choice(false, false))).toBe(false);
    expect(conversionAllowed(acceptAllPrefs())).toBe(false);
  });
});

describe("shouldAskAboutMarketing", () => {
  it("asks once someone who allowed analytics when Marketing was not offered", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(shouldAskAboutMarketing(choice(true, false))).toBe(true);
  });

  it("does not ask when the switch is not offered", () => {
    expect(shouldAskAboutMarketing(choice(true, false))).toBe(false);
  });

  it("a new choice made with the flag on ends it", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(shouldAskAboutMarketing(choice(true, false, true))).toBe(false);
  });

  it.each([
    ["no choice", null],
    ["rejected everything", choice(false, false)],
    ["marketing only", choice(false, true)],
    ["both", choice(true, true)],
  ])("does not ask: %s", (_name, value) => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(shouldAskAboutMarketing(value)).toBe(false);
  });
});
