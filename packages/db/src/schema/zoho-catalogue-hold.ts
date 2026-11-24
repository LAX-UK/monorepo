import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * The Zoho catalogue hold store (design zoho-catalogue-master 3.3, PR 3b): one row per record,
 * field, reason and Zoho value LAX could not apply. Open while `closedAt` is null; closed rows stay
 * as the record's history. Constraints are in migration 0413.
 */
export type ZohoCatalogueHoldWaitsFor =
  | "zoho_edit"
  | "basket_closed"
  | "original_in_register"
  | "reservation_done"
  | "restricted_material_cleared";
export type ZohoCatalogueHoldClosedBy = "recheck_zoho" | "recheck_lax" | "record_gone";

export const zohoCatalogueHold = pgTable(
  "zoho_catalogue_hold",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    module: text("module").$type<"Products" | "Print_Products">().notNull(),
    zohoRecordId: text("zoho_record_id").notNull(),
    /** `holdKey` of the contracts: field, reason and Zoho value. */
    holdKey: text("hold_key").notNull(),
    field: text("field").notNull(),
    reason: text("reason").notNull(),
    zohoValue: jsonb("zoho_value"),
    laxValue: jsonb("lax_value"),
    waitsFor: text("waits_for").$type<ZohoCatalogueHoldWaitsFor>().notNull(),
    message: text("message").notNull(),
    /** What a LAX-side re-check is scoped to: the original's Zoho Product id for a run waiting for it. */
    scopeRef: text("scope_ref"),
    zohoModifiedAt: timestamp("zoho_modified_at", { mode: "date", withTimezone: true }),
    openedAt: timestamp("opened_at", { mode: "date", withTimezone: true }).notNull(),
    /** The last time a pass found the hold still open. */
    checkedAt: timestamp("checked_at", { mode: "date", withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { mode: "date", withTimezone: true }),
    closedBy: text("closed_by").$type<ZohoCatalogueHoldClosedBy>(),
  },
  (table) => [
    uniqueIndex("zoho_catalogue_hold_open_uid")
      .on(table.module, table.zohoRecordId, table.holdKey)
      .where(sql`${table.closedAt} IS NULL`),
    index("zoho_catalogue_hold_record_idx").on(table.module, table.zohoRecordId, table.openedAt),
    index("zoho_catalogue_hold_waiting_idx")
      .on(table.waitsFor, table.scopeRef, table.zohoRecordId)
      .where(sql`${table.closedAt} IS NULL`),
  ],
);

/**
 * LAX's code registries (design 10.2): append-only, never updated or deleted. Constraints are in
 * migration 0413.
 */
export const artworkCodeRegistryArtist = pgTable(
  "artwork_code_registry_artist",
  {
    code: text("code").primaryKey(),
    zohoArtistId: text("zoho_artist_id").notNull(),
    name: text("name").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: timestamp("added_at", { mode: "date", withTimezone: true }).notNull(),
  },
  (table) => [uniqueIndex("artwork_code_registry_artist_zoho_uid").on(table.zohoArtistId)],
);

export const artworkCodeRegistryCollection = pgTable(
  "artwork_code_registry_collection",
  {
    artistCode: text("artist_code")
      .notNull()
      .references(() => artworkCodeRegistryArtist.code, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    addedBy: text("added_by").notNull(),
    addedAt: timestamp("added_at", { mode: "date", withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "artwork_code_registry_collection_pk",
      columns: [table.artistCode, table.code],
    }),
  ],
);

export const artworkCodeRegistryMaker = pgTable("artwork_code_registry_maker", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  addedBy: text("added_by").notNull(),
  addedAt: timestamp("added_at", { mode: "date", withTimezone: true }).notNull(),
});
