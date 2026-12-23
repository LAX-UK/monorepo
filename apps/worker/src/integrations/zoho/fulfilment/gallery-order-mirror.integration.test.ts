import { randomUUID } from "node:crypto";
import { GALLERY_PAYMENT_ACCOUNT_PENDING, projectShopOrderPaid } from "@auction/accounting-domain";
import type { ArtworkRegisterEntry } from "@auction/artwork-register-contracts";
import { closeDb, createDb } from "@auction/db";
import { applyApplicationRoleGrants } from "@auction/db/migrate-roles";
import { DrizzleShopAccountingFactsReader } from "@auction/persistence/repositories";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDrizzleOrderFulfilmentFactsReader } from "./drizzle-order-fulfilment-facts.reader.js";
import { OrderMirror } from "./order-mirror.js";
import type { ZohoRecordState } from "./plan-order.js";
import type { ZohoOrderRecords } from "./zoho-order-modules.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

const GROUP = "LAX-PRT-MP-GAC-26-0037";

/**
 * A gallery print sale (a shop order on the `gallery` channel, 0414) through the existing Zoho
 * order mirror, read as `worker_app` and run in dry run: nothing is sent to Zoho, and no real org
 * is involved. The mirror reads no buyer details, so a walk-in sale with no client mirrors like an
 * online order; a sale still Reserved (not paid in full) is not mirrored. Fixture data only.
 */
describe.skipIf(!ownerUrl || !workerUrl)(
  "gallery sale through the Zoho order mirror (dry run)",
  () => {
    const tag = randomUUID().slice(0, 8);
    const partyId = randomUUID();
    const buyerPartyId = randomUUID();
    const artistId = randomUUID();
    const originalId = randomUUID();
    const printsId = randomUUID();
    const soldOrderId = randomUUID();
    const reservedOrderId = randomUUID();
    const editionIds = [randomUUID(), randomUUID()];
    const zohoProductId = `zp-gallery-${tag}`;
    let owner: pg.Pool;
    let db: ReturnType<typeof createDb> | undefined;
    /** One connection as worker_app, the role the fulfilment mirror connects with. */
    const workerDb = () => {
      db ??= createDb(workerUrl as string);
      return db;
    };

    const galleryOrder = (id: string, paid: boolean) =>
      owner.query(
        `insert into shop_order (id, identity_subject_id, buyer_party_id, fulfilment,
         merchandise_subtotal_pence, fulfilment_surcharge_pence, total_pence, idempotency_key,
         status, paid_at, sales_channel)
       values ($1, $2, $3, 'collect_new_cavendish', 45000, 0, 45000, $4, $5::shop_order_status,
         $6, 'gallery')`,
        [
          id,
          `gallery:${randomUUID()}`,
          buyerPartyId,
          `gallery-sale:${id}`,
          paid ? "paid" : "pending_payment",
          paid ? new Date("2026-11-24T11:00:00.000Z") : null,
        ],
      );

    beforeAll(async () => {
      if (!ownerUrl || !workerUrl) throw new Error("database URLs are required");
      owner = new pg.Pool({ connectionString: ownerUrl });
      await applyApplicationRoleGrants(ownerUrl);
      await owner.query("insert into shop_party (id, display_name) values ($1, $2), ($3, $4)", [
        partyId,
        `Artist ${tag}`,
        buyerPartyId,
        "Gallery customer",
      ]);
      await owner.query("insert into shop_artist (id, party_id, slug) values ($1, $2, $3)", [
        artistId,
        partyId,
        `gallery-artist-${tag}`,
      ]);
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key, zoho_product_id)
       values ($1, $2, 'Harbour at dusk', $3, false, $4, $5)`,
        [originalId, `gallery-orig-${tag}`, artistId, `gallery-mirror:${tag}:o`, zohoProductId],
      );
      await owner.query(
        `insert into shop_artwork (id, slug, title, artist_id, eligible_for_edition_allocation, import_key,
         source_original_artwork_id, run_kind, run_role, run_template, run_size, alloc_buyer,
         alloc_artist, alloc_lax, print_size, print_paper, print_frame)
       values ($1, $2, 'Harbour at dusk (prints)', $3, true, $4, $5, 'limited', 'main', 'custom',
         25, 10, 10, 5, 'A3', 'Hahnemühle Photo Rag', null)`,
        [printsId, `gallery-prints-${tag}`, artistId, `gallery-mirror:${tag}:p`, originalId],
      );
      for (const [i, id] of editionIds.entries()) {
        await owner.query(
          `insert into shop_edition (id, artwork_id, allocation, edition_number, stock_ref)
         values ($1, $2, 'lax', $3, $3)`,
          [id, printsId, 21 + i],
        );
      }
      await galleryOrder(soldOrderId, true);
      await galleryOrder(reservedOrderId, false);
      for (const [orderId, editionId, number] of [
        [soldOrderId, editionIds[0], 21],
        [reservedOrderId, editionIds[1], 22],
      ] as const) {
        await owner.query(
          `insert into shop_order_line (order_id, edition_id, artwork_id, unit_price_pence,
           edition_number, print_label)
         values ($1, $2, $3, 45000, $4, $5)`,
          [orderId, editionId, printsId, number, `${number}/25`],
        );
      }
      await owner.query(
        `insert into shop_gallery_sale (order_id, payment_method, payment_reference,
         recorded_by_subject_id, paid_in_full_at)
       values ($1, 'card_terminal', 'T-0042', 'staff:test', now()),
              ($2, null, null, 'staff:test', null)`,
        [soldOrderId, reservedOrderId],
      );
    });

    afterAll(async () => {
      await owner?.query("delete from shop_gallery_sale where order_id = any($1)", [
        [soldOrderId, reservedOrderId],
      ]);
      if (db) await closeDb(db);
      await owner?.end();
    });

    function mirror() {
      const log = { info: vi.fn(), warn: vi.fn() };
      const zoho: ZohoOrderRecords = {
        async find(module, keyField, key, columns): Promise<ZohoRecordState | null> {
          const seeded: Record<string, ZohoRecordState> = {
            [`Print_Products:${GROUP}`]: { id: "pp-1", fields: { Print_Group_ID: GROUP } },
            [`Edition_Ledgers:group:${GROUP}`]: {
              id: "led-1",
              fields: Object.fromEntries(columns.map((c) => [c, null])),
            },
          };
          void keyField;
          return seeded[`${module}:${key}`] ?? null;
        },
        save: vi.fn(async () => {
          throw new Error("a dry run never writes to Zoho");
        }),
      };
      const original = {
        id: "reg-orig",
        zohoProductId,
        stockCode: "LAX-ORI-MP-GAC-26-0037",
        kind: "original",
      } as ArtworkRegisterEntry;
      const order = new OrderMirror({
        facts: createDrizzleOrderFulfilmentFactsReader(workerDb()),
        register: { findByZohoProductId: vi.fn().mockResolvedValue(original) },
        zoho,
        fields: {
          orderRef: "LAX_Order_Ref",
          framingSpec: "LAX_Framing_Spec",
          dispatchPrints: "LAX_Prints",
        },
        mode: "dry_run",
        log,
      });
      return { order, log, zoho };
    }

    it("holds a paid gallery sale from the books, read as worker_app (review finding 4)", async () => {
      const read = await new DrizzleShopAccountingFactsReader(workerDb()).orderPaid(soldOrderId);
      expect(read.status).toBe("ready");
      if (read.status !== "ready") return;
      expect(read.facts.paidThrough).toBe("gallery");
      // Never booked into the Stripe clearing account: held for finance's answer.
      expect(projectShopOrderPaid(read.facts)).toEqual({
        ok: false,
        refusal: { code: "line_awaiting_accountant", message: GALLERY_PAYMENT_ACCOUNT_PENDING },
      });
    });

    it("reads a paid gallery sale as worker_app like an online order, without the buyer", async () => {
      const facts = await createDrizzleOrderFulfilmentFactsReader(workerDb()).read(soldOrderId);
      expect(facts).toMatchObject({
        orderId: soldOrderId,
        paid: true,
        prints: [
          {
            printsArtworkId: printsId,
            isMainRun: true,
            originalZohoProductId: zohoProductId,
            editionNumber: 21,
            printLabel: "21/25",
            allocation: "lax",
            released: false,
          },
        ],
      });
    });

    it("plans the SKU and the sold counts for a walk-in gallery sale, and writes nothing", async () => {
      const { order, log, zoho } = mirror();
      expect(await order.deliver(soldOrderId)).toEqual({ outcome: "skipped", reason: "dry_run" });
      expect(zoho.save).not.toHaveBeenCalled();
      const planned = log.info.mock.calls.map(([fields]) => fields as { module: string });
      const modules = planned.map((entry) => entry.module);
      expect(modules).toContain("Print_SKUs");
      expect(modules).toContain("Edition_Ledgers");
      const sku = planned.find((entry) => entry.module === "Print_SKUs") as unknown as {
        fields: Record<string, unknown>;
      };
      expect(String(sku.fields.SKU)).toMatch(new RegExp(`^${GROUP}-A3-.*-LAX$`));
    });

    it("does not mirror a gallery sale still Reserved (not paid in full)", async () => {
      const { order, zoho } = mirror();
      expect(await order.deliver(reservedOrderId)).toEqual({
        outcome: "skipped",
        reason: "order_not_paid",
      });
      expect(zoho.save).not.toHaveBeenCalled();
    });
  },
);
