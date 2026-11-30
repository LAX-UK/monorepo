import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import {
  DrizzleArtworkRegisterRepository,
  DrizzleSoldAttentionStore,
  DrizzleZohoArtworkSyncStore,
} from "@auction/persistence/repositories";
import { sql } from "drizzle-orm";
import type { Logger } from "pino";
import { afterAll, describe, expect, it, vi } from "vitest";
import { assessProduct } from "./assess-product.js";
import type { CatalogueProduct } from "./catalogue-product.js";
import { product } from "./fixtures/load-fixtures.js";
import { type GallerySaleMode, GallerySaleRecorder } from "./gallery-sale.js";
import { SoldWhileLiveMonitor } from "./sold-while-live-monitor.js";
import { ZohoArtworkSyncService } from "./zoho-artwork-sync-service.js";

const url = process.env.DATABASE_URL;
const db = url ? createDb(url) : (null as never);

const LISTED = new Date("2026-11-10T09:00:00.000Z");
const MARKED = new Date("2026-11-15T09:30:00.000Z");
const NOW = new Date("2026-11-15T10:00:00.000Z");

const log = { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as Logger;

describe.skipIf(!url)(
  "Zoho Sold becomes a sale in the gallery (Postgres)",
  { timeout: 30_000 },
  () => {
    const register = new DrizzleArtworkRegisterRepository(db);
    const attention = new DrizzleSoldAttentionStore(db);
    const created: string[] = [];
    const products: string[] = [];

    // Remove every row this file made, children first: the register's foreign keys restrict
    // deletes, and its events are append-only, so that trigger is off only inside this transaction.
    // The sync's outcomes and the register's domain events name the rows by Product and record id.
    afterAll(async () => {
      if (created.length === 0) return;
      const ids = sql.join(
        created.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      const aggregateIds = sql.join(
        created.map((id) => sql`${id}`),
        sql`, `,
      );
      const productIds = sql.join(
        products.map((id) => sql`${id}`),
        sql`, `,
      );
      await db.transaction(async (tx) => {
        await tx.execute(
          sql`DELETE FROM zoho_artwork_sync_outcome WHERE zoho_product_id IN (${productIds})`,
        );
        await tx.execute(
          sql`DELETE FROM domain_events
              WHERE aggregate_type = 'artwork_register' AND aggregate_id IN (${aggregateIds})`,
        );
        await tx.execute(
          sql`DELETE FROM artwork_register_sold_attention WHERE register_id IN (${ids})`,
        );
        await tx.execute(sql`DELETE FROM artwork_register_conflict WHERE register_id IN (${ids})`);
        await tx.execute(
          sql`ALTER TABLE artwork_register_event DISABLE TRIGGER artwork_register_event_append_only`,
        );
        await tx.execute(sql`DELETE FROM artwork_register_event WHERE register_id IN (${ids})`);
        await tx.execute(
          sql`ALTER TABLE artwork_register_event ENABLE TRIGGER artwork_register_event_append_only`,
        );
        await tx.execute(sql`DELETE FROM artwork_register WHERE id IN (${ids})`);
      });
      created.length = 0;
      products.length = 0;
    });

    /**
     * Stock codes unique by construction, not by luck: a collection code of this run's own (four
     * capitals or digits, a standard code part) and a counter for the number, so no two calls in a
     * run share a code, and afterAll removes the rows, so later runs find none. A random number
     * per call collided with rows earlier runs had left in the shared database.
     */
    const series = randomUUID().replace(/-/g, "").slice(0, 4).toUpperCase();
    let issued = 0;

    /** A record made from a Zoho Product, on lax.art at `shop-<series>-<n>`; and that Product, now Sold. */
    async function listedOnLaxArt(): Promise<{ id: string; sold: CatalogueProduct }> {
      issued += 1;
      const n = String(issued).padStart(4, "0");
      const base = product(1);
      const available: CatalogueProduct = {
        ...base,
        id: `gs-${randomUUID()}`,
        stockCode: `LAX-ORI-${base.stockCode?.split("-")[2] ?? "PH"}-${series}-26-${n}`,
        status: "Available",
        modifiedAt: LISTED,
      };
      products.push(available.id);
      const entry = assessProduct(available).newEntry;
      if (!entry) throw new Error("fixture product cannot be created");
      const made = await register.create(entry, "zoho", LISTED);
      if (!made.ok) throw new Error(made.reason);
      created.push(made.entry.id);
      const moved = await register.moveOffer({
        registerId: made.entry.id,
        expectedVersion: made.entry.version,
        to: "lax_art",
        ref: { kind: "shop_artwork", id: `shop-${series}-${n}` },
        actor: "staff:s1",
        now: LISTED,
      });
      if (!moved.ok) throw new Error(moved.reason);
      return { id: made.entry.id, sold: { ...available, status: "Sold", modifiedAt: MARKED } };
    }

    function sync(mode: "dry_run" | "live", gallery: GallerySaleMode, zoho: CatalogueProduct) {
      const store = new DrizzleZohoArtworkSyncStore(db);
      const soldWhileLive = new SoldWhileLiveMonitor(attention, register);
      return new ZohoArtworkSyncService({
        mode,
        reader: {
          fetchProduct: async () => zoho,
          fetchModifiedSince: async function* () {},
        } as never,
        images: { syncProduct: async () => ({ status: "checked", changed: false }) as never },
        imageCheck: { listImageCheckCandidates: async () => [] } as never,
        register,
        report: store,
        watermark: store,
        soldWhileLive,
        gallerySales: new GallerySaleRecorder({ mode: gallery, register, soldWhileLive, log }),
        log,
        now: () => NOW,
      });
    }

    const notice = (service: ZohoArtworkSyncService, productId: string) =>
      service.processNotice({ productId, runId: `notice:${randomUUID()}` });

    async function events(registerId: string, type: string) {
      return (await register.listEvents(registerId, 50)).filter((e) => e.type === type);
    }

    it("records the sale, holds payments and raises the staff item; repeating changes nothing", async () => {
      const { id, sold } = await listedOnLaxArt();
      const live = sync("live", "live", sold);

      await notice(live, sold.id);
      const after = await register.findById(id);
      expect(after?.catalogueStatus).toBe("Sold");
      expect(after?.offer).toEqual({ state: "sold", ref: { kind: "gallery_sale", id: sold.id } });
      expect(await attention.isPaused({ registerId: id })).toBe(true);
      const item = await attention.findLive(id);
      expect(item).toMatchObject({ status: "open", place: "lax_art", zohoStatus: "Sold" });

      await notice(live, sold.id);
      await live.runNightly();
      expect((await register.findById(id))?.version).toBe(after?.version);
      expect(await events(id, "gallery_sale_recorded")).toHaveLength(1);
      expect(await events(id, "sold_while_live_raised")).toHaveLength(1);
      expect((await attention.findLive(id))?.id).toBe(item?.id);
      expect(await attention.isPaused({ registerId: id })).toBe(true);
    });

    it("writes nothing in a dry run", async () => {
      const { id, sold } = await listedOnLaxArt();
      const before = await register.findById(id);
      await notice(sync("dry_run", "dry_run", sold), sold.id);
      await sync("dry_run", "dry_run", sold).runNightly();
      const after = await register.findById(id);
      expect(after).toEqual(before);
      expect(await attention.findLive(id)).toBeNull();
      expect(await events(id, "gallery_sale_recorded")).toEqual([]);
    });

    it("with the sync live and the listing mode in dry run, records nothing about the sale", async () => {
      const { id, sold } = await listedOnLaxArt();
      await notice(sync("live", "dry_run", sold), sold.id);
      expect((await register.findById(id))?.offer.state).toBe("lax_art");
      expect(await events(id, "gallery_sale_recorded")).toEqual([]);
    });

    it("Reopen restores the artwork once Zoho no longer says Sold, and the sync leaves it", async () => {
      const { id, sold } = await listedOnLaxArt();
      await notice(sync("live", "live", sold), sold.id);
      const item = await attention.findLive(id);
      await attention.markDealtWith({ id: item?.id ?? "", actor: "staff:s1", now: NOW });

      const corrected: CatalogueProduct = {
        ...sold,
        status: "Available",
        modifiedAt: new Date(MARKED.getTime() + 60_000),
      };
      await notice(sync("live", "live", corrected), sold.id);
      expect((await register.findById(id))?.offer.state).toBe("sold");

      const reopened = await register.reopenGallerySale({
        registerId: id,
        reason: "Marked Sold on the wrong Product",
        actor: "staff:admin",
        now: NOW,
      });
      expect(reopened.ok).toBe(true);
      expect((await register.findById(id))?.offer).toEqual({ state: "held", ref: null });

      await notice(sync("live", "live", corrected), sold.id);
      expect((await register.findById(id))?.offer).toEqual({ state: "held", ref: null });
      expect(await attention.isPaused({ registerId: id })).toBe(false);
    });
  },
);
