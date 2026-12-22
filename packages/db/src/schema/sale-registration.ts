import { relations, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { legalEntity } from "./legal-entities.js";
import { sale } from "./sales.js";

export const saleRegistrationStatusEnum = pgEnum("sale_registration_status", [
  "pending",
  "approved",
  "rejected",
  "withdrawn",
]);

/** How a registration came to exist (migration 0424). */
export const SALE_REGISTRATION_ORIGINS = ["requested", "desk", "automatic"] as const;
export type SaleRegistrationOrigin = (typeof SALE_REGISTRATION_ORIGINS)[number];

export const saleRegistration = pgTable(
  "sale_registration",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sale.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    buyerLegalEntityId: uuid("buyer_legal_entity_id")
      .notNull()
      .references(() => legalEntity.id, { onDelete: "restrict" }),
    status: saleRegistrationStatusEnum("status").notNull().default("pending"),
    requestedAt: timestamp("requested_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
    decidedAt: timestamp("decided_at", { mode: "date", withTimezone: true }),
    decidedByUserId: text("decided_by_user_id").references(() => user.id, { onDelete: "set null" }),
    bidLimit: numeric("bid_limit", { precision: 18, scale: 2 }),
    /** Paddle number for this sale. The sale_paddle ledger records every number ever held. */
    paddleNumber: integer("paddle_number"),
    checkedInAt: timestamp("checked_in_at", { mode: "date", withTimezone: true }),
    laxNotes: text("lax_notes"),
    rejectionReason: text("rejection_reason"),
    /** requested: the bidder asked; desk: staff checked them in; automatic: made for a bidder who needs no registration. */
    origin: text("origin").$type<SaleRegistrationOrigin>().notNull().default("requested"),
  },
  (table) => [
    unique("sale_registration_user_sale_entity_uid").on(
      table.saleId,
      table.userId,
      table.buyerLegalEntityId,
    ),
    index("sale_registration_sale_id_status_idx")
      .on(table.saleId, table.status)
      .where(sql`${table.status} = 'approved'`),
    index("sale_registration_user_id_idx").on(table.userId),
    index("sale_registration_requested_at_idx").on(table.requestedAt),
    unique("sale_registration_sale_paddle_uid").on(table.saleId, table.paddleNumber),
    check(
      "sale_registration_paddle_number_range_check",
      sql`${table.paddleNumber} IS NULL OR ${table.paddleNumber} BETWEEN 1 AND 99999`,
    ),
    check(
      "sale_registration_origin_check",
      sql`${table.origin} IN ('requested', 'desk', 'automatic')`,
    ),
  ],
);

export const saleRegistrationRelations = relations(saleRegistration, ({ one }) => ({
  sale: one(sale, {
    fields: [saleRegistration.saleId],
    references: [sale.id],
  }),
  buyerLegalEntity: one(legalEntity, {
    fields: [saleRegistration.buyerLegalEntityId],
    references: [legalEntity.id],
  }),
  user: one(user, {
    fields: [saleRegistration.userId],
    references: [user.id],
  }),
}));
