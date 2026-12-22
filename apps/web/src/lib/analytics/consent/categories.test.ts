import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MARKETING_CHOICE_LAUNCH,
  acceptAllPrefs,
  gtmAllowed,
  shouldAskAboutMarketing,
} from "./categories";

const BEFORE = "2026-11-13T12:00:00.000Z";
const AFTER = "2027-01-05T09:00:00.000Z";

const choice = (analytics: boolean, marketing: boolean, ts = BEFORE) => ({
  analytics,
  marketing,
  ts,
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

describe("shouldAskAboutMarketing", () => {
  it("asks once someone who allowed analytics before the switch existed", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(shouldAskAboutMarketing(choice(true, false))).toBe(true);
  });

  it("does not ask when the switch is not offered", () => {
    expect(shouldAskAboutMarketing(choice(true, false))).toBe(false);
  });

  it.each([
    ["no choice", null],
    ["rejected everything", choice(false, false)],
    ["marketing only", choice(false, true)],
    ["both", choice(true, true)],
    ["analytics only, chosen after launch", choice(true, false, AFTER)],
    ["a timestamp that cannot be read", choice(true, false, "not a date")],
  ])("does not ask: %s", (_name, value) => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    expect(shouldAskAboutMarketing(value)).toBe(false);
  });

  it("separates earlier choices from later ones at the launch date", () => {
    vi.stubEnv("NEXT_PUBLIC_MARKETING_TAGS", "true");
    const launch = Date.parse(MARKETING_CHOICE_LAUNCH);
    expect(shouldAskAboutMarketing(choice(true, false, new Date(launch - 1).toISOString()))).toBe(
      true,
    );
    expect(shouldAskAboutMarketing(choice(true, false, new Date(launch).toISOString()))).toBe(
      false,
    );
  });
});
