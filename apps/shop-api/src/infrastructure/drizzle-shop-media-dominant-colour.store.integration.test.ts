import { randomUUID } from "node:crypto";
import { createDbFromPool } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeObjectStorage } from "../test-support/fake-object-storage.js";
import { createDrizzleShopMediaDominantColourStore } from "./drizzle-shop-media-dominant-colour.store.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const shopUrl = process.env.DATABASE_URL_SHOP;

describe.skipIf(!ownerUrl || !shopUrl)("shop media main colour store (as shop_app)", () => {
  const tag = randomUUID().slice(0, 8);
  const keys = [
    `shop/artwork/${tag}-a.jpg`,
    `shop/artwork/${tag}-b.jpg`,
    `shop/artwork/${tag}-c.jpg`,
  ];
  const pending = `shop/artwork/${tag}-pending.jpg`;
  const done = `shop/artwork/${tag}-done.jpg`;
  let ownerPool: pg.Pool;
  let shopPool: pg.Pool;

  const insert = (key: string, status: string, hex: string | null) =>
    ownerPool.query(
      `insert into shop_media_asset (key, kind, status, content_type, byte_size, dominant_hex)
       values ($1, 'artwork_image', $2, 'image/jpeg', 10, $3)`,
      [key, status, hex],
    );

  beforeAll(async () => {
    if (!ownerUrl || !shopUrl) throw new Error("Shop integration database URLs are required");
    ownerPool = new pg.Pool({ connectionString: ownerUrl });
    shopPool = new pg.Pool({ connectionString: shopUrl });
    await applyApplicationRoleGrants(ownerUrl);
    for (const key of keys) await insert(key, "active", null);
    await insert(pending, "pending", null);
    await insert(done, "active", "#112233");
  });

  afterAll(async () => {
    await ownerPool.query("delete from shop_media_asset where key like $1", [
      `shop/artwork/${tag}-%`,
    ]);
    await ownerPool.end();
    await shopPool.end();
  });

  const store = () =>
    createDrizzleShopMediaDominantColourStore(
      createDbFromPool(shopPool),
      createFakeObjectStorage(),
    );
  const mine = async (afterKey: string | null) =>
    (await store().listMissing(afterKey, 1000)).filter((key) => key.includes(tag));

  it("lists active pictures with no colour in key order, after the cursor", async () => {
    const [first, , third] = keys;
    expect(await mine(null)).toEqual(keys);
    expect(await mine(first ?? null)).toEqual(keys.slice(1));
    expect(await mine(third ?? null)).toEqual([]);
  });

  it("counts the pictures with no colour and leaves out pending or finished ones", async () => {
    const before = await store().countMissing();
    await insert(`shop/artwork/${tag}-extra.jpg`, "active", null);
    const after = await store().countMissing();
    expect((after.stored ?? 0) - (before.stored ?? 0)).toBe(1);
  });

  it("sets a colour only where there is none", async () => {
    const key = keys[0] ?? "";
    expect(await store().setDominantHex(key, "#abcdef")).toBe(true);
    expect(await store().setDominantHex(key, "#000000")).toBe(false);
    expect(await store().setDominantHex(done, "#000000")).toBe(false);
    const { rows } = await ownerPool.query(
      "select key, dominant_hex from shop_media_asset where key = any($1)",
      [[key, done]],
    );
    expect(Object.fromEntries(rows.map((r) => [r.key, r.dominant_hex]))).toEqual({
      [key]: "#abcdef",
      [done]: "#112233",
    });
  });

  it("reads a picture back from storage in full, and nothing when it is gone", async () => {
    const storage = createFakeObjectStorage();
    const bytes = Buffer.alloc(300, 7);
    await storage.putObject("shop/artwork/there.jpg", bytes, "image/jpeg");
    const reader = createDrizzleShopMediaDominantColourStore(createDbFromPool(shopPool), storage);
    expect((await reader.readPicture("shop/artwork/there.jpg"))?.byteLength).toBe(300);
    expect(await reader.readPicture("shop/artwork/gone.jpg")).toBeNull();
  });
});
