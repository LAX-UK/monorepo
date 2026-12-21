import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { lot } from "./lots.js";
import { telephoneBidBooking } from "./telephone-bid-booking.js";

export const bid = pgTable(
  "bid",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    lotId: uuid("lot_id")
      .notNull()
      .references(() => lot.id, { onDelete: "cascade" }),
    bidderId: text("bidder_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Acting legal entity at time of bid; bidderId remains the human audit trail. */
    buyerLegalEntityId: uuid("buyer_legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    /** Immutable Identity subject at placement time; mirrors `bidder_id` during FK removal expand. */
    subjectId: text("subject_id").references(() => user.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 18, scale: 2 }).notNull(),
    isWinning: boolean("is_winning").notNull().default(false),
    isAutoBid: boolean("is_auto_bid").notNull().default(false),
    maxAutoBidAmount: numeric("max_auto_bid_amount", { precision: 18, scale: 2 }),
    /** Buyer-chosen raise size for proxy auto-bid on this lot. */
    autoBidStepAmount: numeric("auto_bid_step_amount", { precision: 18, scale: 2 }),
    /**
     * When `max_auto_bid_amount` was last set to its current value on this lot (every row of the
     * bidder's standing maximum carries the same time). An earlier maximum wins a tie. Null on
     * rows from before this column, which fall back to their earliest maximum row.
     */
    maxAutoBidSetAt: timestamp("max_auto_bid_set_at", { mode: "date", withTimezone: true }),
    /** e.g. web, absentee, telephone, saleroom */
    placedVia: text("placed_via"),
    telephoneBookingId: uuid("telephone_booking_id").references(() => telephoneBidBooking.id, {
      onDelete: "set null",
    }),
    /** Staff clerk who placed this bid on behalf of the buyer (operator placements). */
    clerkUserId: text("clerk_user_id").references(() => user.id, { onDelete: "set null" }),
    /** Durable idempotency for internal placements (e.g. absentee replay). */
    internalPlacementKey: text("internal_placement_key"),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bid_lot_id_amount_idx").on(table.lotId, table.amount),
    index("bid_lot_id_amount_created_at_idx").on(table.lotId, table.amount, table.createdAt),
    index("bid_bidder_id_idx").on(table.bidderId),
    index("bid_bidder_id_created_at_idx").on(table.bidderId, table.createdAt),
    index("bid_subject_id_idx").on(table.subjectId),
    index("bid_subject_id_created_at_idx").on(table.subjectId, table.createdAt),
    index("bid_buyer_legal_entity_id_idx").on(table.buyerLegalEntityId),
    /** Account record search: the lots bid on for an account, or by one member for it. */
    index("bid_buyer_entity_bidder_lot_idx").on(
      table.buyerLegalEntityId,
      table.bidderId,
      table.lotId,
    ),
    index("bid_lot_id_created_at_idx").on(table.lotId, table.createdAt),
    index("bid_created_at_idx").on(table.createdAt),
    index("bid_clerk_user_id_idx").on(table.clerkUserId),
    uniqueIndex("bid_one_winner_per_lot_uniq")
      .on(table.lotId)
      .where(sql`${table.isWinning} = true`),
    uniqueIndex("bid_internal_placement_key_uniq")
      .on(table.internalPlacementKey)
      .where(sql`${table.internalPlacementKey} IS NOT NULL`),
    check(
      "bid_placed_via_check",
      sql`${table.placedVia} IS NULL OR ${table.placedVia} IN ('web', 'absentee', 'telephone', 'saleroom')`,
    ),
  ],
);

export const bidRelations = relations(bid, ({ one }) => ({
  buyerLegalEntity: one(legalEntity, {
    fields: [bid.buyerLegalEntityId],
    references: [legalEntity.id],
  }),
}));
