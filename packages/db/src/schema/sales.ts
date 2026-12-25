import type { SaleCoverSlots } from "@auction/types";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { venue } from "./venues.js";

/**
 * Band-based buyer-premium tier (stored in `sale.buyer_premium_tiers`).
 * `hammerThresholdMinor` is the inclusive lower bound of the band in minor units (pence for GBP).
 * `rate` is a decimal string with 4 d.p. ("0.1500" = 15%).
 * Bands are stored ascending by threshold from 0 and charged slice by slice: each rate applies
 * only to the part of the hammer inside its band (`BandedBuyerPremiumPolicy`).
 */
export type BuyerPremiumTier = {
  hammerThresholdMinor: number;
  rate: string;
};

/**
 * Single curated press/news link stored in `sale.press_coverage` JSONB.
 */
export type SalePressRef = {
  url: string;
  headline: string;
  outletName: string;
  publishedAt?: string;
  excerpt?: string;
  mentionType?: "feature" | "interview" | "quote" | "roundup";
};

/**
 * Single auction-day event media item stored in `sale.auction_day_images` JSONB.
 * `mediaType` absent or "image" → photo; "video" → video clip.
 */
export type SaleDayPhotoRef = {
  mediaType?: "image" | "video";
  key: string;
  caption?: string;
  alt?: string;
  posterKey?: string;
};

export const saleStatusEnum = pgEnum("sale_status", [
  "draft",
  "scheduled",
  "active",
  "ended",
  "cancelled",
]);

export const saleDeliveryModeEnum = pgEnum("sale_delivery_mode", ["online", "onsite", "hybrid"]);

export const saleHeroPresentationEnum = pgEnum("sale_hero_presentation", ["cover", "video"]);

export const sale = pgTable(
  "sale",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    coverImages: text("cover_images").array().notNull().default([]),
    /**
     * Named cover slots (`default`, `wide`, `phone`): focal point, keep-in-frame area, zoom, alt
     * text and overrides. Reads fall back to the position in `cover_images` for a missing slot.
     */
    coverSlots: jsonb("cover_slots").$type<SaleCoverSlots>().notNull().default({}),
    /** One line of fact shown under the title on the home cover. */
    subtitle: text("subtitle"),
    /** Lots staff chose to lead with, in order (up to 12). */
    featuredLotIds: uuid("featured_lot_ids").array().notNull().default([]),
    /** Position (1 to 3) among the sales pinned to the home page; null when not pinned. */
    homePinOrder: smallint("home_pin_order"),
    /** Last day to consign to the next sale. */
    consignmentDeadline: timestamp("consignment_deadline", { mode: "date", withTimezone: true }),
    deliveryMode: saleDeliveryModeEnum("delivery_mode").notNull().default("onsite"),
    /**
     * When false (default), hybrid online bids require clerk Go Live + lot on block.
     * When true, online bids follow the catalog window before Go Live (legacy open mode).
     */
    allowOnlineBidsBeforeGoLive: boolean("allow_online_bids_before_go_live")
      .notNull()
      .default(false),
    streamUrl: text("stream_url"),
    /** Homepage hero: cover image rotator (default) or marketing video embed. */
    heroPresentation: saleHeroPresentationEnum("hero_presentation").notNull().default("cover"),
    heroVideoUrl: text("hero_video_url"),
    locationName: text("location_name"),
    locationAddress: text("location_address"),
    locationMapUrl: text("location_map_url"),
    locationAddressLine1: text("location_address_line1"),
    locationAddressLine2: text("location_address_line2"),
    locationCity: text("location_city"),
    locationCounty: text("location_county"),
    locationPostcode: text("location_postcode"),
    locationCountry: text("location_country"),
    status: saleStatusEnum("status").notNull().default("draft"),
    /** Internal test sale: never public, never announced. Staff-only toggle. */
    isTest: boolean("is_test").notNull().default(false),
    /**
     * IANA zone the sale quotes its times in (the official zone). Moments stay instants; this only
     * names how they are written. Fixed once the sale is published.
     */
    timeZone: text("time_zone").notNull().default("Europe/London"),
    /** When the sale first left draft; set once, so unpublishing never reopens the time zone. */
    firstPublishedAt: timestamp("first_published_at", { mode: "date", withTimezone: true }),
    startTime: timestamp("start_time", { mode: "date", withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { mode: "date", withTimezone: true }).notNull(),
    previewStartTime: timestamp("preview_start_time", {
      mode: "date",
      withTimezone: true,
    }),
    /**
     * The sale's flat premium, used only when the sale has no bands. The application gives every
     * new sale the standard bands (`STANDARD_BUYER_PREMIUM_BANDS`), so this default only matters
     * for a row written outside it: 15%, the standard's first band, never 25%.
     */
    buyerPremiumRate: numeric("buyer_premium_rate", { precision: 5, scale: 4 })
      .notNull()
      .default("0.15"),
    /**
     * The sale's premium bands, charged slice by slice. When non-null and non-empty they apply
     * to every lot without its own premium, and the flat rate is not used. See
     * `docs/runbooks/buyer-premium-tiers.md`.
     */
    buyerPremiumTiers: jsonb("buyer_premium_tiers").$type<BuyerPremiumTier[] | null>(),
    terms: text("terms"),
    /** Auction-day event photos. Only meaningful for onsite/hybrid; empty array by default. */
    auctionDayImages: jsonb("auction_day_images").$type<SaleDayPhotoRef[]>().notNull().default([]),
    /** Curated external press/news links. Visible across all sale statuses. */
    pressCoverage: jsonb("press_coverage").$type<SalePressRef[]>().notNull().default([]),
    createdByLegalEntityId: uuid("created_by_legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    venueId: uuid("venue_id").references(() => venue.id, { onDelete: "set null" }),
    /**
     * Highest amount a bid or maximum on any lot in this sale may commit to (migration 0449). Null
     * uses the platform default. A lot's own ceiling wins; an override only raises, never above the
     * technical maximum.
     */
    bidCeiling: numeric("bid_ceiling", { precision: 18, scale: 2 }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { mode: "date", withTimezone: true }),
    deletedByUserId: text("deleted_by_user_id").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    check(
      "sale_bid_ceiling_range_check",
      sql`${table.bidCeiling} IS NULL OR (${table.bidCeiling} > 0 AND ${table.bidCeiling} <= 1000000000.00)`,
    ),
    index("sale_status_end_time_idx").on(table.status, table.endTime),
    index("sale_created_by_legal_entity_id_idx").on(table.createdByLegalEntityId),
    index("sale_venue_id_idx").on(table.venueId),
    index("sale_start_time_idx").on(table.startTime),
    index("sale_not_deleted_idx").on(table.id).where(sql`${table.deletedAt} IS NULL`),
    check("sale_end_after_start", sql`${table.endTime} > ${table.startTime}`),
    check(
      "sale_time_zone_names_a_place",
      sql`position('/' in ${table.timeZone}) > 1 AND ${table.timeZone} NOT LIKE 'Etc/%'`,
    ),
    check("sale_subtitle_length", sql`char_length(${table.subtitle}) <= 160`),
    check("sale_featured_lot_ids_max", sql`cardinality(${table.featuredLotIds}) <= 12`),
    check(
      "sale_home_pin_order_range",
      sql`${table.homePinOrder} IS NULL OR ${table.homePinOrder} BETWEEN 1 AND 3`,
    ),
    uniqueIndex("sale_home_pin_order_uid")
      .on(table.homePinOrder)
      .where(sql`${table.homePinOrder} IS NOT NULL AND ${table.deletedAt} IS NULL`),
  ],
);

export const saleRelations = relations(sale, ({ one }) => ({
  createdByLegalEntity: one(legalEntity, {
    fields: [sale.createdByLegalEntityId],
    references: [legalEntity.id],
  }),
  venue: one(venue, {
    fields: [sale.venueId],
    references: [venue.id],
  }),
}));
