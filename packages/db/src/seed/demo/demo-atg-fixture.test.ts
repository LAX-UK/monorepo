import { describe, expect, it, vi } from "vitest";
import { ensureAtgFixture, isAtgSyncEnabled } from "./demo-atg-fixture.js";

describe("ATG test fixture", () => {
  it("reads the sync flag as the API does", () => {
    expect(isAtgSyncEnabled("true")).toBe(true);
    expect(isAtgSyncEnabled("1")).toBe(true);
    expect(isAtgSyncEnabled("false")).toBe(false);
    expect(isAtgSyncEnabled("")).toBe(false);
    expect(isAtgSyncEnabled(undefined)).toBe(false);
  });

  it("writes nothing where ATG sync is enabled, so a made-up auction is never polled", async () => {
    const insert = vi.fn();
    await ensureAtgFixture({ insert } as never, Date.now(), "entity", "true");
    expect(insert).not.toHaveBeenCalled();
  });
});
