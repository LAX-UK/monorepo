import { type BidItemFacts, bidItemArtist } from "@auction/artwork-register-contracts";
import { createDb } from "@auction/db";
import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DrizzleArtworkRegisterRepository } from "./index.js";

/*
 * Bid items in the register (zoho-catalogue-master PR 5, migration 0416): kind object with a
 * LAX-OBJ code from the same issue(), Zoho's facts kept with the record, and a restricted-material
 * clearance tied to the value it cleared.
 */

const url = process.env.DATABASE_URL;
const db = url ? createDb(url) : (null as never);

const T0 = new Date("2026-11-24T09:00:00.000Z");
const T1 = new Date("2026-11-24T10:00:00.000Z");
const T2 = new Date("2026-11-24T11:00:00.000Z");
const T3 = new Date("2026-11-24T12:00:00.000Z");

const watch = (over: Partial<BidItemFacts> = {}): BidItemFacts => ({
  itemType: "watch",
  maker: "Rolex",
  proposedConsignor: { zohoContactId: "C1", name: "Jane Smith" },
  restrictedMaterial: "Ivory",
  restrictedMaterialCleared: null,
  details: {
    materials: "Steel",
    conditionSummary: null,
    provenance: null,
    fields: { Watch_Model: "Submariner", Case_Diameter_mm: 40 },
  },
  ...over,
});

describe.skipIf(!url)("Bid items in the register (Postgres)", { timeout: 30_000 }, () => {
  const repo = new DrizzleArtworkRegisterRepository(db);

  /** As the register repository's own tests: a clean register before each test and after the last. */
  async function clean() {
    await db.execute(
      sql`UPDATE lot SET artwork_register_id = NULL WHERE artwork_register_id IS NOT NULL`,
    );
    await db.execute(sql`TRUNCATE artwork_register_conflict, artwork_register_event`);
    await db.execute(sql`UPDATE artwork_register SET source_original_id = NULL`);
    await db.execute(sql`DELETE FROM artwork_register`);
  }

  beforeEach(clean);
  afterAll(clean);

  async function issued(zohoProductId = "7001", maker = "GEN", item = watch()) {
    const result = await repo.issue(
      "object",
      {
        zohoProductId,
        title: "Rolex Submariner 16610",
        artist: bidItemArtist(item.itemType, item.maker),
        medium: null,
        dimensions: "40 mm",
        year: 1998,
        imageRefs: [],
        catalogueStatus: "Available",
        zohoModifiedAt: T0,
        bidItem: item,
        collectionCode: maker,
      },
      "system",
      T0,
    );
    if (!result.ok) throw new Error(result.message);
    return result.entry;
  }

  it("issues LAX-OBJ codes per category and maker, and keeps Zoho's facts", async () => {
    const first = await issued("7001");
    const second = await issued("7002");
    const jewel = await issued("7003", "GEN", watch({ itemType: "jewellery", maker: null }));
    expect(first.stockCode).toBe("LAX-OBJ-WAT-GEN-26-0001");
    expect(second.stockCode).toBe("LAX-OBJ-WAT-GEN-26-0002");
    expect(jewel.stockCode).toBe("LAX-OBJ-JWL-GEN-26-0001");
    expect(first.kind).toBe("object");
    expect(first.artist).toEqual({ zohoArtistId: null, name: "Rolex", code: "WAT" });
    expect(first.bidItem).toEqual(watch());
    expect(jewel.bidItem?.maker).toBeNull();
    expect(await repo.highestStockNumber({ kind: "object", artist: "WAT", second: "GEN" })).toBe(2);
    // Originals are not counted in a Bid item series, nor the other way round.
    expect(
      await repo.highestStockNumber({ kind: "original", artist: "WAT", second: "GEN" }),
    ).toBeNull();
  });

  it("refuses a category LAX does not have", async () => {
    const result = await repo.issue(
      "object",
      {
        zohoProductId: "7009",
        title: "Bag",
        artist: { zohoArtistId: null, name: "Hermès", code: "BAG" },
        medium: null,
        dimensions: null,
        year: null,
        imageRefs: [],
        catalogueStatus: null,
        collectionCode: "GEN",
      },
      "system",
      T0,
    );
    expect(result).toMatchObject({ ok: false, reason: "invalid_code" });
  });

  it("clears restricted material for the value staff saw, and lapses it when Zoho changes", async () => {
    const entry = await issued();
    const clear = (expected: string) =>
      repo.clearRestrictedMaterial({
        registerId: entry.id,
        expected,
        reason: "CITES certificate on file",
        actor: "staff:admin",
        now: T1,
      });
    expect(await clear("Tortoiseshell")).toEqual({ ok: false, reason: "value_changed" });
    const cleared = await clear("Ivory");
    expect(cleared.ok && cleared.entry.bidItem?.restrictedMaterialCleared).toBe("Ivory");
    expect(await clear("Ivory")).toEqual({ ok: false, reason: "already_cleared" });

    // Another Zoho field changes: the clearance stands.
    const titled = await repo.applyZohoChange(
      { zohoProductId: "7001", modifiedAt: T2, fields: { title: "Rolex Submariner" } },
      T2,
    );
    expect(titled.status === "applied" && titled.entry.bidItem?.restrictedMaterialCleared).toBe(
      "Ivory",
    );

    // Zoho's value changes after the clearance: it lapses, and the history says so.
    const changed = await repo.applyZohoChange(
      { zohoProductId: "7001", modifiedAt: T3, fields: { restrictedMaterial: "Tortoiseshell" } },
      T3,
    );
    expect(changed.status).toBe("applied");
    const after = await repo.findById(entry.id);
    expect(after?.bidItem).toMatchObject({
      restrictedMaterial: "Tortoiseshell",
      restrictedMaterialCleared: null,
    });
    const types = (await repo.listEvents(entry.id, 20)).map((e) => e.type);
    expect(types).toContain("restricted_material_cleared");
    expect(types).toContain("restricted_material_clearance_lapsed");
  });

  it("takes Zoho's Restricted_Material while the record is otherwise held, and lapses the clearance", async () => {
    // Review finding 1: an unknown Maker_Code in the same Zoho edit holds the record, but the new
    // material must still reach the register so no offer path or clearance reads the old value.
    const entry = await issued();
    await repo.clearRestrictedMaterial({
      registerId: entry.id,
      expected: "Ivory",
      reason: "CITES certificate on file",
      actor: "staff:admin",
      now: T1,
    });
    const before = await repo.findById(entry.id);
    const held = (value: string | null, modifiedAt: Date) =>
      repo.applyRestrictedMaterialFromZoho(
        { zohoProductId: "7001", value, modifiedAt },
        modifiedAt,
      );

    expect(await held("Ivory", T2)).toEqual({ status: "unchanged" });
    const changed = await held("Tortoiseshell", T2);
    expect(changed).toMatchObject({ status: "applied", clearanceLapsed: true });
    const after = await repo.findById(entry.id);
    expect(after?.bidItem).toMatchObject({
      restrictedMaterial: "Tortoiseshell",
      restrictedMaterialCleared: null,
    });
    // Nothing else is applied and Zoho's version stays where the last full apply left it.
    expect(after?.title).toBe(before?.title);
    expect(after?.zohoModifiedAt).toEqual(before?.zohoModifiedAt);
    expect(after?.version).toBe((before?.version ?? 0) + 1);
    // The stale value can no longer be cleared.
    expect(
      await repo.clearRestrictedMaterial({
        registerId: entry.id,
        expected: "Ivory",
        reason: "x",
        actor: "staff:admin",
        now: T2,
      }),
    ).toEqual({ ok: false, reason: "value_changed" });
    // An unknown picklist value is kept as Zoho has it, so it still blocks the offer.
    expect(await held(" Coral ", T3)).toMatchObject({ status: "applied", clearanceLapsed: false });
    expect((await repo.findById(entry.id))?.bidItem?.restrictedMaterial).toBe("Coral");
    const types = (await repo.listEvents(entry.id, 20)).map((e) => e.type);
    expect(types.filter((t) => t === "restricted_material_clearance_lapsed")).toHaveLength(1);
  });

  it("ignores an older Zoho read, and records that are not Bid items", async () => {
    const entry = await issued();
    await repo.applyZohoChange(
      { zohoProductId: "7001", modifiedAt: T2, fields: { title: "Rolex Submariner" } },
      T2,
    );
    expect(
      await repo.applyRestrictedMaterialFromZoho(
        { zohoProductId: "7001", value: "Tortoiseshell", modifiedAt: T1 },
        T3,
      ),
    ).toEqual({ status: "stale" });
    expect((await repo.findById(entry.id))?.bidItem?.restrictedMaterial).toBe("Ivory");
    expect(
      await repo.applyRestrictedMaterialFromZoho(
        { zohoProductId: "nope", value: "Ivory", modifiedAt: T3 },
        T3,
      ),
    ).toEqual({ status: "not_found" });
    const original = await repo.create(
      {
        zohoProductId: "5002",
        stockCode: "LAX-ORI-PH-GAC-26-0002",
        kind: "original",
        sourceOriginalId: null,
        title: "Harbour",
        artist: { zohoArtistId: "77", name: "Aidan Phelan", code: "PH" },
        medium: null,
        dimensions: null,
        year: null,
        imageRefs: [],
        catalogueStatus: null,
      },
      "system",
      T0,
    );
    if (!original.ok) throw new Error(original.reason);
    expect(
      await repo.applyRestrictedMaterialFromZoho(
        { zohoProductId: "5002", value: "Ivory", modifiedAt: T3 },
        T3,
      ),
    ).toEqual({ status: "not_a_bid_item" });
  });

  it("publishes a Bid item's changed facts with no serial number or provenance text (nit 13)", async () => {
    const entry = await issued();
    const changed = await repo.applyZohoChange(
      {
        zohoProductId: "7001",
        modifiedAt: T2,
        fields: {
          bidDetails: {
            materials: "Steel",
            conditionSummary: null,
            provenance: "Bought from Mr A. Collector, 1998",
            fields: { Watch_Model: "Submariner", Serial_Number: "T999999" },
          },
        },
      },
      T2,
    );
    expect(changed.status).toBe("applied");
    // The register keeps the full facts for staff...
    expect((await repo.findById(entry.id))?.bidItem?.details.fields.Serial_Number).toBe("T999999");
    // ...the domain event does not.
    const events = await db.execute<{ payload: unknown }>(
      sql`select payload from domain_events where aggregate_id = ${entry.id} and event_type = 'artwork_register.catalogue_changed'`,
    );
    expect(events.rows).toHaveLength(1);
    const text = JSON.stringify(events.rows[0]?.payload);
    expect(text).not.toContain("T999999");
    expect(text).not.toContain("Collector");
    expect(text).toContain("withheld");
    expect(text).toContain("Submariner");
  });

  it("refuses a clearance with nothing to clear, and on an original", async () => {
    const none = await issued("7001", "GEN", watch({ restrictedMaterial: "None" }));
    expect(
      await repo.clearRestrictedMaterial({
        registerId: none.id,
        expected: "Ivory",
        reason: "x",
        actor: "staff:admin",
        now: T1,
      }),
    ).toEqual({ ok: false, reason: "nothing_to_clear" });
    const original = await repo.create(
      {
        zohoProductId: "5001",
        stockCode: "LAX-ORI-PH-GAC-26-0001",
        kind: "original",
        sourceOriginalId: null,
        title: "Harbour",
        artist: { zohoArtistId: "77", name: "Aidan Phelan", code: "PH" },
        medium: null,
        dimensions: null,
        year: null,
        imageRefs: [],
        catalogueStatus: null,
      },
      "system",
      T0,
    );
    if (!original.ok) throw new Error(original.reason);
    expect(original.entry.bidItem).toBeNull();
    expect(
      await repo.clearRestrictedMaterial({
        registerId: original.entry.id,
        expected: "Ivory",
        reason: "x",
        actor: "staff:admin",
        now: T1,
      }),
    ).toEqual({ ok: false, reason: "not_a_bid_item" });
  });

  /** The constraint a refused statement broke (drizzle wraps the Postgres error as its cause). */
  async function brokenConstraint(statement: Promise<unknown>): Promise<string | null> {
    try {
      await statement;
      return null;
    } catch (error) {
      const cause = (error as { cause?: { constraint?: string } }).cause;
      return cause?.constraint ?? null;
    }
  }

  it("is held by the database to one meaning per column", async () => {
    const entry = await issued();
    // A clearance for a value Zoho does not show, or Bid item facts on an original, are refused.
    expect(
      await brokenConstraint(
        db.execute(
          sql`UPDATE artwork_register SET restricted_material_cleared = 'Unknown', restricted_material_cleared_by = 'staff:x', restricted_material_cleared_at = now() WHERE id = ${entry.id}`,
        ),
      ),
    ).toBe("artwork_register_restricted_clearance_check");
    expect(
      await brokenConstraint(
        db.execute(sql`UPDATE artwork_register SET item_type = 'artwork' WHERE id = ${entry.id}`),
      ),
    ).toBe("artwork_register_item_type_check");
  });
});
