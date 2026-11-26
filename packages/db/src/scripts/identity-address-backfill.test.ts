import { describe, expect, it, vi } from "vitest";
import {
  type MissingAddress,
  backfillIdentityAddresses,
  formatBackfillSummary,
  parseBackfillArgs,
} from "./identity-address-backfill.js";

const address = (over: Partial<MissingAddress>): MissingAddress => ({
  id: "addr-secret-1",
  userId: "user-1",
  email: "person@example.com",
  country: "France",
  ...over,
});

const rows = [
  address({}),
  address({ id: "addr-secret-2", country: "Atlantis-secret" }),
  address({ id: "addr-secret-3", userId: "u3", email: "deleted+u3@purged.invalid" }),
];

describe("parseBackfillArgs", () => {
  it("applies by default and dry-runs with --dry-run", () => {
    expect(parseBackfillArgs([])).toEqual({ dryRun: false });
    expect(parseBackfillArgs(["--", "--dry-run"])).toEqual({ dryRun: true });
  });

  it("rejects unknown and repeated flags", () => {
    expect(() => parseBackfillArgs(["--dryrun"])).toThrow(/Unknown argument/);
    expect(() => parseBackfillArgs(["--dry-run", "--dry-run"])).toThrow(/more than once/);
  });
});

describe("backfillIdentityAddresses", () => {
  it("writes nothing in a dry run and counts by category", async () => {
    const copy = vi.fn();
    const counts = await backfillIdentityAddresses(rows, { dryRun: true }, copy);
    expect(copy).not.toHaveBeenCalled();
    expect(counts).toEqual({ copy: 1, unreadableCountry: 1, purgedAccount: 1 });
  });

  it("copies only readable addresses when applying", async () => {
    const copy = vi.fn();
    const counts = await backfillIdentityAddresses(rows, { dryRun: false }, copy);
    expect(copy).toHaveBeenCalledTimes(1);
    expect(copy).toHaveBeenCalledWith(rows[0], "FR");
    expect(counts.copy).toBe(1);
  });

  it("reports counts only, with no ids or country text", async () => {
    const counts = await backfillIdentityAddresses(rows, { dryRun: true }, vi.fn());
    for (const dryRun of [true, false]) {
      const line = formatBackfillSummary(counts, { dryRun });
      expect(line).toMatch(/copy=1|copied=1/);
      expect(line).not.toMatch(/secret|Atlantis|user-1|example\.com/);
    }
    expect(formatBackfillSummary(counts, { dryRun: true })).toContain("would_copy=1");
  });
});
