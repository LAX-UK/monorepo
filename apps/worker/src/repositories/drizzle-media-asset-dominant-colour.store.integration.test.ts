import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleMediaAssetDominantColourStore } from "./drizzle-media-asset-dominant-colour.store.js";
import { DrizzleMediaAssetProcessorRepository } from "./drizzle-media-asset-processor.repository.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;

describe.skipIf(!ownerUrl)("DrizzleMediaAssetDominantColourStore", () => {
  const tag = randomUUID().slice(0, 8);
  const stored = [`uploads/${tag}/a.jpg`, `uploads/${tag}/b.jpg`, `uploads/${tag}/c.jpg`];
  const external = `https://pictures.test/${tag}/ext.jpg`;
  const done = `uploads/${tag}/done.jpg`;
  let owner: pg.Pool;
  let repository: DrizzleMediaAssetDominantColourStore;
  let processor: DrizzleMediaAssetProcessorRepository;

  const mine = async (afterKey: string | null, limit = 1000) =>
    (await repository.listMissing(afterKey, limit)).filter((key) => key.includes(tag));

  beforeAll(async () => {
    if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
    owner = new pg.Pool({ connectionString: ownerUrl });
    repository = new DrizzleMediaAssetDominantColourStore(createDb(ownerUrl));
    processor = new DrizzleMediaAssetProcessorRepository(createDb(ownerUrl));
    for (const key of [...stored, external]) {
      await owner.query(
        `insert into media_asset (key, width, height, blur_data_url) values ($1, 10, 10, 'data:image/webp;base64,AA')`,
        [key],
      );
    }
    await owner.query(
      `insert into media_asset (key, width, height, blur_data_url, dominant_hex)
       values ($1, 10, 10, 'data:image/webp;base64,AA', '#112233')`,
      [done],
    );
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.query("delete from media_asset where key like $1 or key like $2", [
      `uploads/${tag}/%`,
      `https://pictures.test/${tag}/%`,
    ]);
    await owner.end();
  });

  it("lists only pictures with no colour, in key order, after the cursor", async () => {
    const [first, second, third] = stored;
    // Addresses sort before upload keys ("h" before "u").
    expect(await mine(null)).toEqual([external, ...stored]);
    expect(await mine(external)).toEqual(stored);
    expect(await mine(first ?? null)).toEqual([second, third]);
    expect(await mine(third ?? null)).toEqual([]);
    expect(await mine(null)).not.toContain(done);
  });

  it("keeps the key order when the list is cut by the limit", async () => {
    const page = await repository.listMissing(`uploads/${tag}/`, 2);
    expect(page).toEqual([...page].sort());
    expect(page.length).toBeLessThanOrEqual(2);
  });

  it("counts pictures with no colour, split into stored and external", async () => {
    const before = await repository.countMissing();
    await owner.query(
      `insert into media_asset (key, width, height, blur_data_url) values ($1, 1, 1, 'x'), ($2, 1, 1, 'x')`,
      [`uploads/${tag}/extra-stored.jpg`, `https://pictures.test/${tag}/extra-ext.jpg`],
    );
    const after = await repository.countMissing();
    expect(after.stored - before.stored).toBe(1);
    expect(after.external - before.external).toBe(1);
  });

  it("sets a colour only where there is none, and never overwrites one", async () => {
    const key = stored[0] ?? "";
    expect(await repository.setDominantHex(key, "#abcdef")).toBe(true);
    expect(await repository.setDominantHex(key, "#000000")).toBe(false);
    expect(await repository.setDominantHex(done, "#000000")).toBe(false);
    const { rows } = await owner.query(
      "select key, dominant_hex from media_asset where key = any($1)",
      [[key, done]],
    );
    expect(Object.fromEntries(rows.map((r) => [r.key, r.dominant_hex]))).toEqual({
      [key]: "#abcdef",
      [done]: "#112233",
    });
    expect(await mine(null)).not.toContain(key);
  });

  it("leaves the size and preview of a picture alone when it sets the colour", async () => {
    const key = stored[1] ?? "";
    await repository.setDominantHex(key, "#010203");
    const { rows } = await owner.query(
      "select width, height, blur_data_url from media_asset where key = $1",
      [key],
    );
    expect(rows[0]).toEqual({ width: 10, height: 10, blur_data_url: "data:image/webp;base64,AA" });
  });

  it("writes the colour with the size and preview when a picture is processed", async () => {
    const key = `uploads/${tag}/processed.jpg`;
    await processor.upsertProcessed({
      key,
      width: 5,
      height: 6,
      blurDataURL: "data:image/webp;base64,BB",
      dominantHex: "#0a0b0c",
    });
    await processor.upsertProcessed({
      key,
      width: 5,
      height: 6,
      blurDataURL: "data:image/webp;base64,BB",
      dominantHex: "#0d0e0f",
    });
    const { rows } = await owner.query("select dominant_hex from media_asset where key = $1", [
      key,
    ]);
    expect(rows[0]).toEqual({ dominant_hex: "#0d0e0f" });
  });

  it("keeps an earlier colour when a picture is processed again without one", async () => {
    const key = `uploads/${tag}/reprocessed.jpg`;
    const base = { key, width: 5, height: 6, blurDataURL: "data:image/webp;base64,BB" };
    await processor.upsertProcessed({ ...base, dominantHex: null });
    const first = await owner.query("select dominant_hex from media_asset where key = $1", [key]);
    expect(first.rows[0]).toEqual({ dominant_hex: null });
    await processor.upsertProcessed({ ...base, dominantHex: "#0a0b0c" });
    await processor.upsertProcessed({ ...base, dominantHex: null });
    const kept = await owner.query("select dominant_hex from media_asset where key = $1", [key]);
    expect(kept.rows[0]).toEqual({ dominant_hex: "#0a0b0c" });
  });
});
