import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";

/**
 * LAX Admin › Finance › Accounting: what London Art Exchange Ltd sends to Zoho Books. The staff
 * app fixes the company (shop-api serves it as the `lax_admin` surface), so no request names one.
 * A page of documents and the result of Try again or Release are the shared accounting shapes of
 * `@auction/types` (`AccountingQueuePage`, `AccountingTryAgainResult`, `AccountingReleaseResult`).
 *
 * Routes, under `/admin/v1`:
 * - `GET  /finance/accounting`                      a tab's page of documents with the counts
 * - `GET  /finance/accounting/books/status`         the company's Books connection, read only
 * - `POST /finance/accounting/:documentId/try-again`, `/book-today` and `/release`:
 *   `accounting.write`, a recent sign-in; asking twice is safe (an already queued document is answered as such). Another
 *   company's document answers 404.
 */

export const ADMIN_ACCOUNTING_TABS = ["needs_person", "failed", "waiting", "issued"] as const;

export const AdminAccountingQuerySchema = Type.Object({
  tab: Type.Optional(Type.Union(ADMIN_ACCOUNTING_TABS.map((tab) => Type.Literal(tab)))),
  /** An exact LAX reference; checked again by the shared reference rule. */
  reference: Type.Optional(Type.String({ maxLength: 128 })),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
  offset: Type.Optional(Type.Integer({ minimum: 0, maximum: 50_000 })),
});
export type AdminAccountingQuery = Static<typeof AdminAccountingQuerySchema>;

export const AdminAccountingDocumentParamsSchema = Type.Object({
  documentId: Type.String({ format: "uuid" }),
});

/** "Book on today's date": the day the person confirmed, so nothing is booked on another one. */
export const AdminAccountingBookTodaySchema = Type.Object({
  date: Type.String({ pattern: "^\\d{4}-\\d{2}-\\d{2}$" }),
});

/** Why a Try again or a Release was refused; the reason a person reads is in `error`. */
export const AdminAccountingRefusalSchema = Type.Object({
  error: Type.String(),
  code: Type.String(),
});

/** How the company's Books connection stands, as the read-only card words it. */
export const ADMIN_ACCOUNTING_CONNECTION_STATES = [
  "connected",
  "needs_reconnecting",
  "not_connected",
] as const;

export const AdminAccountingBooksStatusSchema = Type.Object({
  legalName: Type.String(),
  state: Type.Union(ADMIN_ACCOUNTING_CONNECTION_STATES.map((state) => Type.Literal(state))),
  /** When the connection was made; null when not connected. */
  connectedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  /** When the sign-in was last renewed; null before the first renewal. */
  lastRefreshedAt: Type.Union([Type.String({ format: "date-time" }), Type.Null()]),
  /** The code of the problem that needs a reconnect; never a token or Zoho's own text. */
  problemCode: Type.Union([Type.String(), Type.Null()]),
});
export type AdminAccountingBooksStatus = Static<typeof AdminAccountingBooksStatusSchema>;

/** Where Bid admin manages the Books connections, as the LAX Admin card names it. */
export const BOOKS_CONNECTIONS_MANAGED_IN = "Bid admin › Finance › Integrations › Zoho Books";
