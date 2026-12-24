import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { artistProfile } from "./artist-profiles.js";
import { artworkRegister } from "./artwork-register.js";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { sale } from "./sales.js";

export const lotAuctionTypeEnum = pgEnum("auction_type", [
  "english",
  "dutch",
  "sealed",
  "buy_it_now",
]);

export const lotStatusEnum = pgEnum("lot_status", [
  "draft",
  "scheduled",
  "active",
  "ended",
  "cancelled",
  /** no valid winner after anti-shilling re-check at close. */
  "voided",
]);

export const lot = pgTable(
  "lot",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    saleId: uuid("sale_id").references(() => sale.id, { onDelete: "set null" }),
    lotNumber: integer("lot_number"),
    sellerLegalEntityId: uuid("seller_legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    /** artist registry FK */
    artistId: uuid("artist_id").references(() => artistProfile.id, {
      onDelete: "restrict",
    }),
    /**
     * The artwork register record this lot offers, when it has one. The register holds the offer
     * state (one place at a time across lax.art and Bid); a lot with no link behaves as before.
     */
    artworkRegisterId: uuid("artwork_register_id").references(() => artworkRegister.id, {
      onDelete: "restrict",
    }),
    /** gates publish when artist is pending */
    artistReviewRequired: boolean("artist_review_required").notNull().default(false),
    title: text("title").notNull(),
    description: text("description"),
    medium: text("medium"),
    dimensions: text("dimensions"),
    images: text("images").array().notNull().default([]),
    /** The photograph shows the work in its frame, so its size is the framed size. */
    /** Staff mark works with any side over 150 cm, frame or crate included: the large storage band. */
    storageLarge: boolean("storage_large").notNull().default(false),
    photoIncludesFrame: boolean("photo_includes_frame").notNull().default(false),
    /** Framed size in centimetres, when the work is sold framed. */
    framedWidthCm: numeric("framed_width_cm", { precision: 7, scale: 1 }),
    framedHeightCm: numeric("framed_height_cm", { precision: 7, scale: 1 }),
    auctionType: lotAuctionTypeEnum("auction_type").notNull(),
    startingPrice: numeric("starting_price", { precision: 18, scale: 2 }).notNull(),
    reservePrice: numeric("reserve_price", { precision: 18, scale: 2 }),
    buyNowPrice: numeric("buy_now_price", { precision: 18, scale: 2 }),
    currentPrice: numeric("current_price", { precision: 18, scale: 2 }).notNull(),
    /**
     * The lot's own buyer's premium, set only when staff override the sale's. NULL means the lot
     * uses its sale's premium (bands, else flat rate); see `resolveBuyerPremium`. No default.
     */
    buyerPremiumRate: numeric("buyer_premium_rate", { precision: 5, scale: 4 }),
    startTime: timestamp("start_time", { mode: "date", withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { mode: "date", withTimezone: true }).notNull(),
    /** Set when a late bid extends the close (anti-sniping): the end time the extension produced. */
    extendedUntil: timestamp("extended_until", { mode: "date", withTimezone: true }),
    status: lotStatusEnum("status").notNull().default("draft"),
    /** set when lot is voided (e.g. `no_valid_winner` after anti-shilling at close). */
    voidedReason: text("voided_reason"),
    /** seller entity was archived; admin reviews before unscheduling. */
    archivedSeller: boolean("archived_seller").notNull().default(false),
    winnerId: text("winner_id").references(() => user.id, { onDelete: "set null" }),
    /** winner's acting legal entity at time of win */
    buyerLegalEntityId: uuid("buyer_legal_entity_id").references(() => legalEntity.id, {
      onDelete: "set null",
    }),
    minBidIncrement: numeric("min_bid_increment", { precision: 18, scale: 2 })
      .notNull()
      .default("1.00"),
    /** When false, buyers cannot set proxy auto-bid on this lot. */
    autoBidEnabled: boolean("auto_bid_enabled").notNull().default(true),
    /** Floor for buyer-chosen auto-bid step; defaults to minBidIncrement when null. */
    autoBidStepMin: numeric("auto_bid_step_min", { precision: 18, scale: 2 }),
    /** Ceiling for buyer-chosen auto-bid step. */
    autoBidStepMax: numeric("auto_bid_step_max", { precision: 18, scale: 2 }),
    /** Optional allowed step values (e.g. [10, 25, 50]); when set, buyers pick from list only. */
    autoBidStepPresets: jsonb("auto_bid_step_presets").$type<number[] | null>(),
    dutchDecrementAmount: numeric("dutch_decrement_amount", { precision: 18, scale: 2 }),
    dutchDecrementIntervalMs: integer("dutch_decrement_interval_ms").notNull().default(60_000),
    dutchLastDecrementAt: timestamp("dutch_last_decrement_at", {
      mode: "date",
      withTimezone: true,
    }),
    /**
     * Highest amount a bid or maximum on this lot may commit to (migration 0449). Null uses the
     * sale's ceiling, else the platform default. An override only raises the ceiling it replaces; never above the technical maximum.
     */
    bidCeiling: numeric("bid_ceiling", { precision: 18, scale: 2 }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    /** Catalog/marketing JSON (estimate, provenance, image alts, …) — see `LotMarketingDetails` in @auction/types */
    marketingDetails: jsonb("marketing_details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    deletedAt: timestamp("deleted_at", { mode: "date", withTimezone: true }),
    deletedByUserId: text("deleted_by_user_id").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    check(
      "lot_bid_ceiling_range_check",
      sql`${table.bidCeiling} IS NULL OR (${table.bidCeiling} > 0 AND ${table.bidCeiling} <= 1000000000.00)`,
    ),
    index("lot_seller_legal_entity_id_idx").on(table.sellerLegalEntityId),
    index("lot_artist_id_idx").on(table.artistId),
    index("lot_artist_review_required_idx").on(table.artistReviewRequired),
    index("lot_buyer_legal_entity_id_idx").on(table.buyerLegalEntityId),
    index("lot_artwork_register_id_idx")
      .on(table.artworkRegisterId)
      .where(sql`${table.artworkRegisterId} IS NOT NULL`),
    uniqueIndex("lot_artwork_register_open_uid")
      .on(table.artworkRegisterId)
      .where(
        sql`${table.artworkRegisterId} IS NOT NULL AND ${table.deletedAt} IS NULL AND ${table.status} IN ('draft', 'scheduled', 'active')`,
      ),
    index("lot_status_end_time_idx").on(table.status, table.endTime),
    index("lot_sale_id_idx").on(table.saleId),
    index("lot_sale_id_status_idx").on(table.saleId, table.status),
    index("lot_not_deleted_idx").on(table.id).where(sql`${table.deletedAt} IS NULL`),
    index("lot_sale_id_not_deleted_idx").on(table.saleId).where(sql`${table.deletedAt} IS NULL`),
    check(
      "lot_framed_size_check",
      sql`(${table.framedWidthCm} IS NULL) = (${table.framedHeightCm} IS NULL) AND (${table.framedWidthCm} IS NULL OR (${table.framedWidthCm} > 0 AND ${table.framedHeightCm} > 0))`,
    ),
    uniqueIndex("lot_sale_id_lot_number_uid")
      .on(table.saleId, table.lotNumber)
      .where(sql`${table.saleId} IS NOT NULL AND ${table.lotNumber} IS NOT NULL`),
  ],
);

export const lotRelations = relations(lot, ({ one }) => ({
  sellerLegalEntity: one(legalEntity, {
    fields: [lot.sellerLegalEntityId],
    references: [legalEntity.id],
  }),
  artist: one(artistProfile, {
    fields: [lot.artistId],
    references: [artistProfile.id],
  }),
  buyerLegalEntity: one(legalEntity, {
    fields: [lot.buyerLegalEntityId],
    references: [legalEntity.id],
  }),
}));
