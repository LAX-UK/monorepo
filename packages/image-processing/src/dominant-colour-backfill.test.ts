import { describe, expect, it, vi } from "vitest";
import {
  type DominantColourBackfillStore,
  backfillDominantColour,
} from "./dominant-colour-backfill.js";

const PICTURE = Buffer.from("picture");

/** An in-memory table of pictures: key -> colour (null while missing), in key order. */
function fakeStore(rows: Record<string, string | null>, unreadable: string[] = []) {
  const readPicture = vi.fn(async (key: string) => (unreadable.includes(key) ? null : PICTURE));
  const store: DominantColourBackfillStore = {
    countMissing: async () => ({
      stored: Object.entries(rows).filter(([k, v]) => v === null && !k.startsWith("https://"))
        .length,
      external: Object.entries(rows).filter(([k, v]) => v === null && k.startsWith("https://"))
        .length,
    }),
    listMissing: async (afterKey, limit) =>
      Object.keys(rows)
        .sort()
        .filter((key) => rows[key] === null && (afterKey === null || key > afterKey))
        .slice(0, limit),
    readPicture,
    setDominantHex: async (key, hex) => {
      if (rows[key] !== null) return false;
      rows[key] = hex;
      return true;
    },
  };
  return { store, rows, readPicture };
}

describe("backfillDominantColour", () => {
  it("a dry run only counts, split by source, and reads and writes nothing", async () => {
    const { store, rows, readPicture } = fakeStore({
      "a.jpg": null,
      "b.jpg": "#112233",
      "https://x.test/c.jpg": null,
    });
    const report = await backfillDominantColour(store, async () => "#000000", { apply: false });
    expect(report).toEqual({ mode: "dry-run", missing: { stored: 1, external: 1 } });
    expect(readPicture).not.toHaveBeenCalled();
    expect(rows["a.jpg"]).toBeNull();
  });

  it("fills every missing colour across several batches and leaves set ones alone", async () => {
    const { store, rows } = fakeStore({
      "a.jpg": null,
      "b.jpg": "#112233",
      "c.jpg": null,
      "d.jpg": null,
    });
    const report = await backfillDominantColour(store, async () => "#abcdef", {
      apply: true,
      batchSize: 2,
    });
    expect(report).toMatchObject({ mode: "apply", visited: 3, filled: 3, unreadable: 0 });
    expect(rows).toEqual({
      "a.jpg": "#abcdef",
      "b.jpg": "#112233",
      "c.jpg": "#abcdef",
      "d.jpg": "#abcdef",
    });
  });

  it("passes an unreadable picture once, reports it, and still finishes the rest", async () => {
    const { store, rows } = fakeStore({ "a.jpg": null, "b.jpg": null, "c.jpg": null }, ["a.jpg"]);
    const skipped: string[] = [];
    const report = await backfillDominantColour(store, async () => "#010203", {
      apply: true,
      batchSize: 1,
      onSkipped: (key) => skipped.push(key),
    });
    expect(report).toMatchObject({ visited: 3, filled: 2, unreadable: 1 });
    expect(skipped).toEqual(["a.jpg"]);
    expect(rows["a.jpg"]).toBeNull();
    expect(rows["c.jpg"]).toBe("#010203");
  });

  it("counts a picture that fails to measure as unreadable instead of stopping", async () => {
    const { store } = fakeStore({ "a.jpg": null, "b.jpg": null });
    const readColour = vi
      .fn<(bytes: Buffer) => Promise<string>>()
      .mockRejectedValueOnce(new Error("bad_image"))
      .mockResolvedValue("#0a0b0c");
    const onSkipped = vi.fn();
    const report = await backfillDominantColour(store, readColour, { apply: true, onSkipped });
    expect(report).toMatchObject({ visited: 2, filled: 1, unreadable: 1 });
    expect(onSkipped).toHaveBeenCalledWith("a.jpg", "bad_image");
  });

  it("stops at the limit, and a second run carries on where the first stopped", async () => {
    const { store, rows } = fakeStore({ "a.jpg": null, "b.jpg": null, "c.jpg": null });
    const first = await backfillDominantColour(store, async () => "#111111", {
      apply: true,
      limit: 2,
      batchSize: 5,
    });
    expect(first).toMatchObject({ visited: 2, filled: 2 });
    const second = await backfillDominantColour(store, async () => "#111111", { apply: true });
    expect(second).toMatchObject({ visited: 1, filled: 1 });
    const third = await backfillDominantColour(store, async () => "#111111", { apply: true });
    expect(third).toMatchObject({ visited: 0, filled: 0 });
    expect(Object.values(rows).every((value) => value === "#111111")).toBe(true);
  });

  it("does not overwrite a colour another writer set in the meantime", async () => {
    const { store } = fakeStore({ "a.jpg": null });
    const racing: DominantColourBackfillStore = {
      ...store,
      setDominantHex: async () => false,
    };
    const report = await backfillDominantColour(racing, async () => "#222222", { apply: true });
    expect(report).toMatchObject({ visited: 1, filled: 0, alreadySet: 1 });
  });

  it("stops the run on a database error instead of skipping the picture", async () => {
    const { store } = fakeStore({ "a.jpg": null, "b.jpg": null });
    const failing: DominantColourBackfillStore = {
      ...store,
      setDominantHex: async () => {
        throw new Error("connection lost");
      },
    };
    await expect(
      backfillDominantColour(failing, async () => "#222222", { apply: true }),
    ).rejects.toThrow("connection lost");
  });
});
