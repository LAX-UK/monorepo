import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildPgConnectionConfig } from "./ssl.js";

const migrationUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "../drizzle");
const forward = readFileSync(
  join(drizzleDir, "0410_open_edition_collector_share.sql"),
  "utf8",
).replaceAll("--> statement-breakpoint", "");

/**
 * Runs against a database migrated to 0410, inside one transaction that is always rolled back.
 * Each probe sits in a savepoint so a refused row does not end the transaction.
 */
describe.skipIf(!migrationUrl)(
  "migration 0410 open edition collector share",
  { timeout: 30_000 },
  () => {
    let client: pg.Client;
    let artistId: string;
    let serial = 0;

    async function accepts(sql: string, params: unknown[] = []): Promise<boolean> {
      await client.query("savepoint probe");
      try {
        await client.query(sql, params);
        return true;
      } catch {
        return false;
      } finally {
        await client.query("rollback to savepoint probe");
      }
    }

    function artworkInsert(columns: Record<string, unknown>) {
      serial += 1;
      const values: Record<string, unknown> = {
        slug: `ratio-${serial}-${Date.now()}`,
        title: "Probe",
        artist_id: artistId,
        eligible_for_edition_allocation: false,
        import_key: `ratio:${serial}:${Date.now()}`,
        ...columns,
      };
      const names = Object.keys(values);
      return {
        sql: `insert into shop_artwork (${names.map((n) => `"${n}"`).join(", ")})
              values (${names.map((_, i) => `$${i + 1}`).join(", ")}) returning id`,
        params: Object.values(values),
      };
    }

    async function insertArtwork(columns: Record<string, unknown>): Promise<string> {
      const probe = artworkInsert(columns);
      const { rows } = await client.query(probe.sql, probe.params);
      return rows[0].id as string;
    }

    const open = (extra: Record<string, unknown> = {}) => ({
      run_kind: "open",
      run_role: "main",
      open_ratio_buyer: 10,
      open_ratio_artist: 10,
      open_ratio_lax: 4,
      ...extra,
    });

    beforeAll(async () => {
      client = new pg.Client(buildPgConnectionConfig(migrationUrl as string));
      await client.connect();
    });

    afterAll(async () => {
      await client.end();
    });

    beforeEach(async () => {
      await client.query("rollback");
      await client.query("begin");
      const party = await client.query(
        "insert into shop_party (display_name, kind) values ('Probe artist', 'artist') returning id",
      );
      const artist = await client.query(
        "insert into shop_artist (party_id, slug) values ($1, $2) returning id",
        [party.rows[0].id, `ratio-artist-${Date.now()}`],
      );
      artistId = artist.rows[0].id as string;
    });

    it("accepts an open run with a ratio, and one written by the previous release", async () => {
      for (const columns of [
        open(),
        open({ open_ratio_buyer: 0, open_ratio_artist: 0, open_ratio_lax: 1 }),
        { run_kind: "open", run_role: "main", open_default_artist_pct: 50 },
      ]) {
        const probe = artworkInsert(columns);
        expect(await accepts(probe.sql, probe.params), JSON.stringify(columns)).toBe(true);
      }
    });

    it.each([
      ["an open run with neither ratio nor percent", { run_kind: "open", run_role: "main" }],
      [
        "a ratio with nothing in it",
        open({ open_ratio_buyer: 0, open_ratio_artist: 0, open_ratio_lax: 0 }),
      ],
      ["a negative ratio", open({ open_ratio_buyer: -1 })],
      ["a ratio missing a part", open({ open_ratio_lax: null })],
      [
        "a limited run with a ratio",
        {
          run_kind: "limited",
          run_role: "main",
          run_template: "custom",
          run_size: 40,
          alloc_buyer: 0,
          alloc_artist: 30,
          alloc_lax: 10,
          open_ratio_buyer: 0,
          open_ratio_artist: 1,
          open_ratio_lax: 1,
        },
      ],
      [
        "an original with a ratio",
        { open_ratio_buyer: 1, open_ratio_artist: 1, open_ratio_lax: 1 },
      ],
    ])("refuses %s", async (_name, columns) => {
      const probe = artworkInsert(columns);
      expect(await accepts(probe.sql, probe.params)).toBe(false);
    });

    it("backfills an open run stored as a percent with the equal ratio, collector 0", async () => {
      const legacy = await insertArtwork({
        run_kind: "open",
        run_role: "main",
        open_default_artist_pct: 70,
      });
      await client.query(forward);
      const { rows } = await client.query(
        `select open_ratio_buyer, open_ratio_artist, open_ratio_lax, open_default_artist_pct
           from shop_artwork where id = $1`,
        [legacy],
      );
      expect(rows[0]).toEqual({
        open_ratio_buyer: 0,
        open_ratio_artist: 70,
        open_ratio_lax: 30,
        open_default_artist_pct: 70,
      });
    });

    it("checks a batch's split three ways and keeps held prints within LAX's", async () => {
      const run = await insertArtwork(open());
      const batch = (counts: Record<string, number>) => ({
        sql: `insert into shop_edition_stock_batch
                (artwork_id, first_stock_ref, quantity, buyer_count, artist_count, lax_count,
                 held_for_buyer_count, custody_status, added_by_subject_id)
              values ($1, $2, $3, $4, $5, $6, $7, 'unprinted', 'probe')`,
        params: [
          run,
          counts.first ?? 1,
          counts.quantity,
          counts.buyer ?? 0,
          counts.artist,
          counts.lax,
          counts.held ?? 0,
        ],
      });
      const ok = [
        { quantity: 20, buyer: 9, artist: 8, lax: 3 },
        { quantity: 20, artist: 8, lax: 12, held: 9 },
      ];
      for (const counts of ok) {
        const probe = batch(counts);
        expect(await accepts(probe.sql, probe.params), JSON.stringify(counts)).toBe(true);
      }
      const refused = [
        { quantity: 20, buyer: 9, artist: 8, lax: 4 },
        { quantity: 20, artist: 8, lax: 12, held: 13 },
        { quantity: 20, buyer: 1, artist: 8, lax: 11, held: 1 },
      ];
      for (const counts of refused) {
        const probe = batch(counts);
        expect(await accepts(probe.sql, probe.params), JSON.stringify(counts)).toBe(false);
      }
      // What the previous release writes still fits: no collector columns, artist + LAX.
      expect(
        await accepts(
          `insert into shop_edition_stock_batch
             (artwork_id, first_stock_ref, quantity, artist_count, lax_count, custody_status,
              added_by_subject_id)
           values ($1, 1, 10, 5, 5, 'unprinted', 'probe')`,
          [run],
        ),
      ).toBe(true);
    });

    it("marks only LAX prints as held for the collector", async () => {
      const run = await insertArtwork(open());
      const print = (allocation: string, held: boolean, ref: number) =>
        accepts(
          `insert into shop_edition (artwork_id, stock_ref, allocation, held_for_buyer)
           values ($1, $2, $3, $4)`,
          [run, ref, allocation, held],
        );
      expect(await print("lax", true, 1)).toBe(true);
      expect(await print("artist", true, 2)).toBe(false);
      expect(await print("original_buyer_entitlement", true, 3)).toBe(false);
      expect(await print("original_buyer_entitlement", false, 4)).toBe(true);
    });

    it("ends a hold only with the print transferred to the collector or kept by LAX", async () => {
      const run = await insertArtwork(open());
      const print = (allocation: string, held: boolean, ended: boolean, ref: number) =>
        accepts(
          `insert into shop_edition
             (artwork_id, stock_ref, allocation, held_for_buyer, collector_hold_ended_at)
           values ($1, $2, $3, $4, case when $5 then now() end)`,
          [run, ref, allocation, held, ended],
        );
      expect(await print("original_buyer_entitlement", false, true, 1)).toBe(true);
      expect(await print("lax", false, true, 2)).toBe(true);
      // Still held once the hold ended, or an artist print with a hold: refused.
      expect(await print("lax", true, true, 3)).toBe(false);
      expect(await print("artist", false, true, 4)).toBe(false);
    });

    it("starts every run and batch in ratio period 0", async () => {
      const run = await insertArtwork(open());
      const { rows } = await client.query(
        "select open_ratio_period from shop_artwork where id = $1",
        [run],
      );
      expect(rows[0].open_ratio_period).toBe(0);
      const batch = await client.query(
        `insert into shop_edition_stock_batch
           (artwork_id, first_stock_ref, quantity, artist_count, lax_count, custody_status,
            added_by_subject_id)
         values ($1, 1, 2, 1, 1, 'unprinted', 'probe') returning ratio_period`,
        [run],
      );
      expect(batch.rows[0].ratio_period).toBe(0);
    });
  },
);
