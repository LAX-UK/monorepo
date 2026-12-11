import { PAGE_COVER_KEYS, PAGE_COVER_LOOKS } from "@auction/types";
import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { lot } from "./lots.js";

/**
 * The cover picture staff chose for a LAX Bid content page, one row per page. A page with no row
 * has no staff pick, and its cover falls to the department picture, the latest sold lot or a
 * plain title.
 */
export const pageCover = pgTable(
  "page_cover",
  {
    pageKey: text("page_key", { enum: PAGE_COVER_KEYS }).primaryKey(),
    /** Storage key of a picture uploaded to LAX. */
    imageKey: text("image_key").notNull(),
    /** The stored picture's pixel size, read when staff chose it. */
    imageWidth: integer("image_width").notNull(),
    imageHeight: integer("image_height").notNull(),
    /** Where the subject sits, 0 (left or top) to 1 (right or bottom). */
    focalX: doublePrecision("focal_x").notNull(),
    focalY: doublePrecision("focal_y").notNull(),
    /** The area that stays in frame on a phone; all four are set together or none is. */
    phoneCropX: doublePrecision("phone_crop_x"),
    phoneCropY: doublePrecision("phone_crop_y"),
    phoneCropWidth: doublePrecision("phone_crop_width"),
    phoneCropHeight: doublePrecision("phone_crop_height"),
    look: text("look", { enum: PAGE_COVER_LOOKS }).notNull(),
    /** What the picture shows, for people who cannot see it. */
    alt: text("alt"),
    /** The sold lot the picture comes from, so the cover credits it. */
    creditLotId: uuid("credit_lot_id").references(() => lot.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    updatedBy: text("updated_by"),
  },
  (table) => [
    check("page_cover_page_key", sql`${table.pageKey} IN ('sell', 'about', 'private_sales')`),
    check("page_cover_look", sql`${table.look} IN ('photo', 'object')`),
    check(
      "page_cover_alt_length",
      sql`${table.alt} IS NULL OR char_length(${table.alt}) BETWEEN 1 AND 300`,
    ),
    check("page_cover_image_key_length", sql`char_length(${table.imageKey}) BETWEEN 1 AND 1024`),
    check("page_cover_size", sql`${table.imageWidth} > 0 AND ${table.imageHeight} > 0`),
    check(
      "page_cover_focal_range",
      sql`${table.focalX} BETWEEN 0 AND 1 AND ${table.focalY} BETWEEN 0 AND 1`,
    ),
    check(
      "page_cover_phone_crop",
      sql`(${table.phoneCropX} IS NULL AND ${table.phoneCropY} IS NULL AND ${table.phoneCropWidth} IS NULL AND ${table.phoneCropHeight} IS NULL)
        OR (num_nonnulls(${table.phoneCropX}, ${table.phoneCropY}, ${table.phoneCropWidth}, ${table.phoneCropHeight}) = 4
          AND ${table.phoneCropX} >= 0 AND ${table.phoneCropY} >= 0
          AND ${table.phoneCropWidth} > 0 AND ${table.phoneCropHeight} > 0
          AND ${table.phoneCropX} + ${table.phoneCropWidth} <= 1
          AND ${table.phoneCropY} + ${table.phoneCropHeight} <= 1)`,
    ),
  ],
);
