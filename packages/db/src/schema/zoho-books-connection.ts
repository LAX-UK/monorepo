import { sql } from "drizzle-orm";
import { bigint, check, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth.js";

/**
 * One Zoho Books organisation the platform may call (EU data centre). OAuth tokens are only ever
 * stored sealed (the AES-256-GCM `v1:` envelope that also protects Xero and Identity tokens); there
 * is no plaintext column. Constraints are in migration 0369.
 */
export const zohoBooksConnection = pgTable(
  "zoho_books_connection",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Zoho's organisation id: one row per Books organisation (legal entity). */
    organizationId: text("organization_id").notNull().unique(),
    /** Envelope of the long-lived refresh token. Never null: a connection without one is not stored. */
    refreshTokenSealed: text("refresh_token_sealed").notNull(),
    /** Envelope of the short-lived access token; null until the first refresh. */
    accessTokenSealed: text("access_token_sealed"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      mode: "date",
      withTimezone: true,
    }),
    connectionStatus: text("connection_status")
      .$type<"healthy" | "needs_reauth">()
      .notNull()
      .default("healthy"),
    /** A short code, never Zoho's response text: for example `zoho_books_invalid_grant`. */
    lastRefreshErrorCode: text("last_refresh_error_code"),
    /** The Books organisation's name as Zoho reported it when staff connected it. */
    organizationName: text("organization_name"),
    /** The legal entity the organisation was connected for (`london_auction_xchange` or `london_art_exchange`). */
    legalEntity: text("legal_entity"),
    connectedByUserId: text("connected_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    connectedAt: timestamp("connected_at", { mode: "date", withTimezone: true }),
    /** When an access token was last minted from the refresh token. */
    lastRefreshedAt: timestamp("last_refreshed_at", { mode: "date", withTimezone: true }),
    /** Counts every write to the connection: the compare-and-set `version` of the token store. */
    rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date", withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "zoho_books_connection_refresh_token_sealed_envelope_chk",
      sql`${table.refreshTokenSealed} LIKE 'v1:%'`,
    ),
    check(
      "zoho_books_connection_access_token_sealed_envelope_chk",
      sql`${table.accessTokenSealed} IS NULL OR ${table.accessTokenSealed} LIKE 'v1:%'`,
    ),
    check(
      "zoho_books_connection_status_chk",
      sql`${table.connectionStatus} IN ('healthy', 'needs_reauth')`,
    ),
    /** One organisation per legal entity; rows with no entity are exempt. */
    uniqueIndex("zoho_books_connection_legal_entity_uq")
      .on(table.legalEntity)
      .where(sql`${table.legalEntity} IS NOT NULL`),
    check(
      "zoho_books_connection_legal_entity_chk",
      sql`${table.legalEntity} IS NULL OR ${table.legalEntity} IN ('london_auction_xchange', 'london_art_exchange')`,
    ),
  ],
);
