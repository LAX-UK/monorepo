import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDrizzlePrintGroupFactsReader } from "./drizzle-print-group-facts.reader.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * Runs the reader as `worker_app`, the role the fulfilment mirror connects with. The Shop tables it
 * reads are denied to that role as a whole, so this fails if the column grants are missing.
 */
describe.skipIf(!ownerUrl || !workerUrl)("print group facts reader as worker_app", () => {
  const tag = randomUUID().slice(0, 8);
  const partyId = randomUUID();
  const artistId = randomUUID();
  const originalId = randomUUID();
  const printsId = randomUUID();
  const proofId = randomUUID();
  const secondId = randomUUID();
  let owner: pg.Pool;

  beforeAll(async () => {
    if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
    owner = new pg.Pool({ connectionString: ownerUrl });
    await applyApplicationRoleGrants(ownerUrl);
    await owner.query("insert into shop_party (id, display_name) values ($1, $2)", [
      partyId,
      `Artist ${tag}`,
    ]);
    await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
      artistId,
      partyId,
      `print-artist-${tag}`,
    ]);
    await owner.query(
      `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, zoho_product_id)
       values ($1, $2, 'Harbour at dusk', $3, false, $4, $5)`,
      [originalId, `harbour-${tag}`, artistId, `print-group:${tag}:o`, `zp-${tag}`],
    );
    await owner.query(
      `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer,
         alloc_artist, alloc_lax, medium, dimensions, year_created)
       values ($1, $2, 'Harbour at dusk (prints)', $3, true, $4, $5, 'limited', 'main', 'custom',
         4, 2, 1, 1, 'Screenprint', '50 x 70 cm', 2026)`,
      [printsId, `harbour-prints-${tag}`, artistId, `print-group:${tag}:p`, originalId],
    );
    // A proof listing is made from the main run and copies its original.
    await owner.query(
      `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_size, alloc_buyer, alloc_artist, alloc_lax,
         proof_type, main_run_artwork_id)
       values ($1, $2, 'Harbour at dusk (proof)', $3, true, $4, $5, 'limited', 'proof', 1, 0, 0, 1,
         'ap', $6)`,
      [proofId, `harbour-proof-${tag}`, artistId, `print-group:${tag}:x`, originalId, printsId],
    );
    const editions: [string, number, number | null][] = [
      ["original_buyer_entitlement", 1, null],
      ["original_buyer_entitlement", 2, null],
      ["artist", 3, null],
      ["lax", 4, null],
      ["lax", 5, 1],
    ];
    for (const [allocation, ref, proof] of editions) {
      await owner.query(
        `insert into shop_edition (artwork_id, allocation, edition_number, stock_ref, proof_number)
         values ($1, $2::shop_edition_allocation, $3, $4, $5)`,
        [printsId, allocation, proof === null ? ref : null, ref, proof],
      );
    }
  });

  afterAll(async () => {
    if (!owner) return;
    await owner.query("delete from shop_edition where artwork_id = $1", [printsId]);
    await owner.query("delete from shop_artwork where id in ($1, $2, $3)", [
      proofId,
      secondId,
      printsId,
    ]);
    await owner.query("delete from shop_artwork where id = $1", [originalId]);
    await owner.query("delete from shop_artist where id = $1", [artistId]);
    await owner.query("delete from shop_party where id = $1", [partyId]);
    await owner.end();
  });

  it("reads the listing, its original and the run's prints by who owns them, without proofs", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const reader = createDrizzlePrintGroupFactsReader(createDb(workerUrl!));
    expect(await reader.read(printsId)).toEqual({
      printsArtworkId: printsId,
      isMainRun: true,
      otherMainRunsOnOriginal: 0,
      title: "Harbour at dusk (prints)",
      medium: "Screenprint",
      dimensions: "50 x 70 cm",
      year: 2026,
      original: { artworkId: originalId, zohoProductId: `zp-${tag}` },
      editionType: "Numbered",
      total: 4,
      collector: 2,
      artist: 1,
      lax: 1,
      openRatio: null,
      heldForCollector: 0,
    });
  });

  it("reads an open run's ratio and its prints held for the collector and not yet sold", async () => {
    const openId = randomUUID();
    await owner.query(
      `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, open_ratio_buyer, open_ratio_artist,
         open_ratio_lax, open_default_artist_pct)
       values ($1, $2, 'Harbour at dusk (open)', $3, true, $4, $5, 'open', 'main', 10, 10, 4, 42)`,
      [openId, `harbour-open-${tag}`, artistId, `print-group:${tag}:open`, originalId],
    );
    const prints: [string, boolean, string][] = [
      ["lax", true, "authorised"],
      ["lax", true, "sold"],
      ["lax", true, "reserved"],
      ["artist", false, "not_authorised"],
      ["lax", false, "authorised"],
    ];
    for (const [index, [allocation, held, listing]] of prints.entries()) {
      await owner.query(
        `insert into shop_edition (artwork_id, allocation, stock_ref, held_for_buyer, listing_status)
         values ($1, $2::shop_edition_allocation, $3, $4, $5::shop_edition_listing_status)`,
        [openId, allocation, index + 1, held, listing],
      );
    }
    try {
      // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
      const reader = createDrizzlePrintGroupFactsReader(createDb(workerUrl!));
      expect(await reader.read(openId)).toMatchObject({
        editionType: "Open",
        openRatio: { collector: 10, artist: 10, lax: 4 },
        // Held and on sale, and held in a checkout: 2. The one LAX sold while held is not counted.
        heldForCollector: 2,
        collector: 0,
        artist: 1,
        lax: 4,
      });
      // Saved by the release before the ratio: read from its percent, nothing for the collector.
      await owner.query(
        `update shop_artwork set open_ratio_buyer = null, open_ratio_artist = null,
           open_ratio_lax = null, open_default_artist_pct = 70 where id = $1`,
        [openId],
      );
      expect((await reader.read(openId))?.openRatio).toEqual({ collector: 0, artist: 70, lax: 30 });
    } finally {
      await owner.query("delete from shop_edition where artwork_id = $1", [openId]);
      await owner.query("delete from shop_artwork where id = $1", [openId]);
    }
  });

  it("says a proof listing is not the main run", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const reader = createDrizzlePrintGroupFactsReader(createDb(workerUrl!));
    expect(await reader.read(proofId)).toMatchObject({ isMainRun: false, total: 0 });
  });

  it("counts another main run made from the same original, and not a proof", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const reader = createDrizzlePrintGroupFactsReader(createDb(workerUrl!));
    expect((await reader.read(printsId))?.otherMainRunsOnOriginal).toBe(0);
    await owner.query(
      `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer,
         alloc_artist, alloc_lax)
       values ($1, $2, 'Harbour at dusk (second set)', $3, true, $4, $5, 'limited', 'main', 'custom',
         4, 2, 1, 1)`,
      [secondId, `harbour-second-${tag}`, artistId, `print-group:${tag}:s`, originalId],
    );
    expect((await reader.read(printsId))?.otherMainRunsOnOriginal).toBe(1);
  });

  it("says a listing with no original has none, and a missing listing is null", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const reader = createDrizzlePrintGroupFactsReader(createDb(workerUrl!));
    expect((await reader.read(originalId))?.original).toBeNull();
    expect(await reader.read(randomUUID())).toBeNull();
  });
});
