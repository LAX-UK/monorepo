import { describe, expect, it } from "vitest";
import { isViewerFixtureAvailable } from "./fixture-gate.js";

describe("isViewerFixtureAvailable", () => {
  it("is available in development and test runs", () => {
    expect(isViewerFixtureAvailable("development", undefined)).toBe(true);
    expect(isViewerFixtureAvailable("test", undefined)).toBe(true);
  });

  it("is a 404 in a production build unless started on purpose for the browser tests", () => {
    expect(isViewerFixtureAvailable("production", undefined)).toBe(false);
    expect(isViewerFixtureAvailable("production", "0")).toBe(false);
    expect(isViewerFixtureAvailable("production", "1")).toBe(true);
  });
});
