import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { readUserReadCutoverFromEnv } from "./applied-user-read-cutover.js";
import { createDb } from "./client.js";
import {
  API_PAYOUT_RECORD_TABLES,
  API_PAYOUT_STATEMENT_TABLES,
  FINANCE_SETTING_READ_TABLES,
  LAX_AUCTIONS_USE_TABLES,
  SELLER_TERMS_INSERT_SELECT_TABLES,
  SELLER_TERMS_RECOMPUTE_UPDATE_COLUMNS,
  WORKER_ACCOUNTING_APPEND_ONLY_TABLES,
  WORKER_ACCOUNTING_BOOKS_STATUS_APPEND_ONLY_TABLES,
  WORKER_ACCOUNTING_BOOKS_STATUS_RUN_TABLES,
  WORKER_ACCOUNTING_BOOKS_STATUS_RUN_UPDATE_COLUMNS,
  WORKER_ACCOUNTING_BOOKS_STATUS_TABLES,
  WORKER_ACCOUNTING_BOOKS_STATUS_UPDATE_COLUMNS,
  WORKER_ACCOUNTING_COPY_ATTEMPT_TABLES,
  WORKER_ACCOUNTING_COPY_ATTEMPT_UPDATE_COLUMNS,
  WORKER_ACCOUNTING_DOCUMENT_TABLES,
  WORKER_ACCOUNTING_DOCUMENT_UPDATE_COLUMNS,
  WORKER_ACCOUNTING_HISTORY_READ_COLUMNS,
  WORKER_ACCOUNTING_READ_TABLES,
  WORKER_ANONYMISATION_SCRUB_COLUMNS,
  WORKER_CODE_REGISTRY_TABLES,
  WORKER_DENY_TABLES,
  WORKER_DIRECT_BANK_REFUND_UPDATE_COLUMNS,
  WORKER_EMAIL_SUPPRESSION_UPDATE_COLUMNS,
  WORKER_PAYOUT_DISBURSEMENT_INSERT_COLUMNS,
  WORKER_PAYOUT_DISBURSEMENT_UPDATE_COLUMNS,
  WORKER_RECONCILIATION_REPORT_TABLES,
  WORKER_RECONCILIATION_REPORT_UPDATE_COLUMNS,
  WORKER_REOFFER_READ_COLUMNS,
  WORKER_REOFFER_TABLES,
  WORKER_REOFFER_UPDATE_COLUMNS,
  WORKER_SELLER_TERMS_READ_COLUMNS,
  WORKER_SHOP_ENQUIRY_READ_COLUMNS,
  WORKER_SHOP_INVOICE_READ_COLUMNS,
  WORKER_SHOP_ORDER_FULFILMENT_READ_COLUMNS,
  WORKER_SHOP_ORDER_READ_COLUMNS,
  WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS,
  WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS,
  WORKER_SHOP_PRINT_GROUP_READ_COLUMNS,
  WORKER_SOLD_ATTENTION_UPDATE_COLUMNS,
  WORKER_STRIPE_ACCOUNT_READ_TABLES,
  WORKER_STRIPE_ATTRIBUTION_READ_COLUMNS,
  WORKER_STRIPE_BALANCE_TXN_TABLES,
  WORKER_STRIPE_CURSOR_TABLES,
  WORKER_STRIPE_CURSOR_UPDATE_COLUMNS,
  WORKER_ZOHO_BOOKS_INSERT_COLUMNS,
  WORKER_ZOHO_BOOKS_SELECT_COLUMNS,
  WORKER_ZOHO_BOOKS_UPDATE_COLUMNS,
  WORKER_ZOHO_CATALOGUE_HOLD_TABLES,
  WORKER_ZOHO_CATALOGUE_MIGRATION_TABLES,
  WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES,
  WORKER_ZOHO_CATALOGUE_SYNC_TABLES,
} from "./migrate-roles.js";
import {
  expectTablePrivileges,
  expectUniformTablePrivileges,
  readTablePrivileges,
} from "./role-contract/table-privileges.test-helpers.js";
import { expectZohoBooksConnectionGrants } from "./role-contract/zoho-books-connection-privileges.test-helpers.js";
import {
  absenteeBid,
  bid,
  domainEvent,
  domainEventDelivery,
  failedJobs,
  lotLifecycleSnapshot,
  notificationOutbox,
  payment,
  payout,
  payoutLine,
} from "./schema/index.js";
import { buildPgConnectionConfig } from "./ssl.js";

/** Every column of the seller-terms table, including the ones settlement must never rewrite. */
const SELLER_TERMS_PROBE_COLUMNS = [
  ...SELLER_TERMS_RECOMPUTE_UPDATE_COLUMNS,
  "payment_id",
  "lot_id",
  "seller_legal_entity_id",
  "hammer_pence",
  "premium_pence",
  "legacy_platform_fee_pence",
] as const;

/**
 * Every column of `table` the worker is granted by any of its Shop read grants: several grants may
 * read the same table (the print group and the enquiry read shop_artwork; the Deal name and the
 * Shop invoice read shop_order), and each test checks the table holds nothing beyond their union.
 */
function grantedShopColumns(table: string): string[] {
  return [
    ...new Set(
      [
        ...WORKER_SHOP_ENQUIRY_READ_COLUMNS,
        ...WORKER_SHOP_PRINT_GROUP_READ_COLUMNS,
        ...WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS,
        ...WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS,
        ...WORKER_SHOP_ORDER_READ_COLUMNS,
        ...WORKER_SHOP_INVOICE_READ_COLUMNS,
        ...WORKER_SHOP_ORDER_FULFILMENT_READ_COLUMNS,
      ]
        .filter(([name]) => name === table)
        .flatMap(([, columns]) => [...columns]),
    ),
  ].sort();
}

const WORKER_URL = process.env.DATABASE_URL_WORKER ?? process.env.WORKER_APP_DATABASE_URL;
const { Client } = pg;

async function withWorkerClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  if (!WORKER_URL) throw new Error("DATABASE_URL_WORKER is required");
  const client = new Client(buildPgConnectionConfig(WORKER_URL));
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Cutover gate: worker_app can perform delivery, payment maintenance, and lifecycle writes. */
describe.skipIf(!WORKER_URL)("worker_app role contract", { timeout: 60_000 }, () => {
  it("holds only the token columns it reads and writes on the Zoho Books connections, never DELETE or TRUNCATE", async () => {
    await withWorkerClient(async (client) => {
      await expectZohoBooksConnectionGrants(client, {
        select: [...WORKER_ZOHO_BOOKS_SELECT_COLUMNS],
        insert: [...WORKER_ZOHO_BOOKS_INSERT_COLUMNS],
        update: [...WORKER_ZOHO_BOOKS_UPDATE_COLUMNS],
      });
    });
  });

  it("inserts, reads, updates and deletes LAX Auctions use, but never truncates it", async () => {
    await withWorkerClient(async (client) => {
      for (const table of LAX_AUCTIONS_USE_TABLES) {
        for (const [privilege, allowed] of [
          ["SELECT", true],
          ["INSERT", true],
          ["UPDATE", true],
          ["DELETE", true],
          ["TRUNCATE", false],
        ] as const) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table} ${privilege}`).toBe(allowed);
        }
      }
    });
  });

  it("reads and writes the ATG auction read columns the poll stores", async () => {
    await withWorkerClient(async (client) => {
      for (const column of [
        "remote_checked_at",
        "remote_published",
        "remote_approved",
        "remote_status_code",
        "remote_missing_at",
        "remote_starts_at",
        "remote_ends_at",
      ]) {
        for (const privilege of ["SELECT", "UPDATE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.atg_auction_link', $1, $2) as allowed",
            [column, privilege],
          );
          expect(result.rows[0]?.allowed, `${column}:${privilege}`).toBe(true);
        }
      }
    });
  });

  it("updates only the worker Sold-while-live columns, so it cannot re-point an item", async () => {
    await withWorkerClient(async (client) => {
      const rows = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name,
                has_column_privilege(current_user, 'public.artwork_register_sold_attention', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'artwork_register_sold_attention'`,
      );
      const allowed = rows.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(allowed.sort()).toEqual([...WORKER_SOLD_ATTENTION_UPDATE_COLUMNS].sort());
      for (const column of ["zoho_product_id", "register_id", "place", "override_reason"]) {
        expect(allowed, column).not.toContain(column);
      }
    });
  });

  it("reads payout money records and statements and never writes them, except a payout's transfers", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        [...API_PAYOUT_RECORD_TABLES, ...API_PAYOUT_STATEMENT_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      // The worker adds a transfer before Stripe is asked and records the answer (column-limited
      // below); it never rewrites one wholesale or removes one.
      expectTablePrivileges(rows, (row) => row.privilege === "SELECT");
    });
  });

  it("has no access to the closing-soon email record the Bid API keeps", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["closing_soon_email_lot"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, () => false);
    });
  });

  it("reads the refund watch a payout send checks before paying a lot, and never writes it", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["stripe_refund_watch"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, (row) => row.privilege === "SELECT");
    });
  });

  it("adds a transfer through named columns only, and may delete a payout line a hold merges away", async () => {
    await withWorkerClient(async (client) => {
      const columns = await client.query<{ column_name: string }>(
        `select column_name::text from information_schema.columns
          where table_schema = 'public' and table_name = 'payout_disbursement'
            and has_column_privilege(current_user, 'public.payout_disbursement', column_name, 'INSERT')
          order by column_name`,
      );
      expect(columns.rows.map((row) => row.column_name)).toEqual(
        [...WORKER_PAYOUT_DISBURSEMENT_INSERT_COLUMNS].sort(),
      );
      const lines = await readTablePrivileges(
        client,
        ["payout_line"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(lines, (row) => row.privilege !== "TRUNCATE");
    });
  });

  it("records a transfer's answer in the columns an answer changes and no others", async () => {
    await withWorkerClient(async (client) => {
      const columns = await client.query<{ column_name: string }>(
        `select column_name::text from information_schema.columns
          where table_schema = 'public' and table_name = 'payout_disbursement'
            and has_column_privilege(current_user, 'public.payout_disbursement', column_name, 'UPDATE')
          order by column_name`,
      );
      expect(columns.rows.map((row) => row.column_name)).toEqual(
        [...WORKER_PAYOUT_DISBURSEMENT_UPDATE_COLUMNS].sort(),
      );
      for (const never of ["payout_id", "line_id", "method", "amount_minor", "idempotency_key"]) {
        expect(
          columns.rows.map((row) => row.column_name),
          never,
        ).not.toContain(never);
      }
    });
  });

  it("records the books' answer on a direct bank refund and adds audit rows, and cannot read the sending account", async () => {
    await withWorkerClient(async (client) => {
      const columns = await client.query<{ column_name: string }>(
        `select column_name::text from information_schema.columns
          where table_schema = 'public' and table_name = 'direct_bank_refund'
            and has_column_privilege(current_user, 'public.direct_bank_refund', column_name, 'UPDATE')
          order by column_name`,
      );
      expect(columns.rows.map((row) => row.column_name)).toEqual(
        [...WORKER_DIRECT_BANK_REFUND_UPDATE_COLUMNS].sort(),
      );
      const refunds = await readTablePrivileges(
        client,
        ["direct_bank_refund"],
        ["SELECT", "INSERT", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(refunds, (row) => row.privilege === "SELECT");
      const audit = await readTablePrivileges(
        client,
        ["direct_bank_refund_audit"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(audit, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      // information_schema hides columns a role cannot see, so the catalogue is read directly.
      const source = await client.query<{ column_name: string; allowed: boolean }>(
        `select attname::text as column_name,
                has_column_privilege(current_user, attrelid, attname, 'SELECT') as allowed
           from pg_attribute
          where attrelid = 'public.payment_bank_source'::regclass and attnum > 0 and not attisdropped`,
      );
      expect(source.rows.length).toBeGreaterThan(0);
      for (const column of source.rows) expect(column.allowed, column.column_name).toBe(false);
    });
  });

  it("reads the bidding settings, and reads and purges used confirmation tokens without adding or changing any", async () => {
    await withWorkerClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"];
      const settings = await readTablePrivileges(client, ["bid_bidding_setting"], privileges);
      expectTablePrivileges(settings, (row) => row.privilege === "SELECT");
      const uses = await readTablePrivileges(client, ["bid_large_confirmation_use"], privileges);
      expectTablePrivileges(uses, (row) => ["SELECT", "DELETE"].includes(row.privilege));
    });
  });

  it("reads and deletes held inbound enquiry mail for the purge, and never adds or changes any", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["enquiry_inbound_quarantine"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "DELETE"].includes(row.privilege));
    });
  });

  it("reads and deletes unsent staff reply drafts for the purge and erasure, and never adds or changes any", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["marketing_enquiry_reply_draft"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "DELETE"].includes(row.privilege));
    });
  });

  it("updates the emailed-reply columns enquiry erasure scrubs, the staff review reason included", async () => {
    await withWorkerClient(async (client) => {
      const columns = await client.query<{ column_name: string }>(
        `select column_name::text from information_schema.columns
          where table_schema = 'public' and table_name = 'marketing_enquiry_message'
            and has_column_privilege(current_user, 'public.marketing_enquiry_message', column_name, 'UPDATE')
          order by column_name`,
      );
      const updatable = columns.rows.map((row) => row.column_name);
      // Written out, so widening or narrowing the grant is a visible change here too.
      expect(updatable).toEqual([
        "attachments",
        "body",
        "review_reason",
        "rfc_message_id",
        "subject",
      ]);
      const scrub = WORKER_ANONYMISATION_SCRUB_COLUMNS.find(
        ([table]) => table === "marketing_enquiry_message",
      );
      expect([...(scrub?.[1] ?? [])].sort()).toEqual(updatable);
      for (const column of ["enquiry_id", "direction", "held_reason", "from_email_hash"]) {
        expect(updatable, column).not.toContain(column);
      }
    });
  });

  it("adds to buyer refunds and reads them, never changing or removing one", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["payment_refund"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("reads stock locations and their moves for the Zoho mirror, and never writes either", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["artwork_location", "artwork_location_move"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, (row) => row.privilege === "SELECT");
      await client.query("select id, name, status from artwork_location limit 1");
      await client.query(
        "select register_id, location_id, moved_at from artwork_location_move limit 1",
      );
    });
  });

  it("keeps the Zoho catalogue sync's tables, and deletes only results and passes past retention", async () => {
    await withWorkerClient(async (client) => {
      const purged: readonly string[] = WORKER_ZOHO_CATALOGUE_SYNC_PURGE_TABLES;
      const rows = await readTablePrivileges(
        client,
        [...WORKER_ZOHO_CATALOGUE_SYNC_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(
        rows,
        (row) =>
          ["SELECT", "INSERT", "UPDATE"].includes(row.privilege) ||
          (row.privilege === "DELETE" && purged.includes(row.table_name)),
      );
    });
  });

  it("keeps the Zoho catalogue cut-over report and never deletes from it (0412)", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        [...WORKER_ZOHO_CATALOGUE_MIGRATION_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expect(rows.length).toBeGreaterThan(0);
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT", "UPDATE"].includes(row.privilege));
    });
  });

  it("keeps catalogue holds without deleting them, and only appends to the code registries (0413)", async () => {
    await withWorkerClient(async (client) => {
      const holds = await readTablePrivileges(
        client,
        [...WORKER_ZOHO_CATALOGUE_HOLD_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expect(holds.length).toBeGreaterThan(0);
      expectTablePrivileges(holds, (row) => ["SELECT", "INSERT", "UPDATE"].includes(row.privilege));
      const registry = await readTablePrivileges(
        client,
        [...WORKER_CODE_REGISTRY_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expect(registry.length).toBeGreaterThan(0);
      expectTablePrivileges(registry, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("reads the Shop columns the catalogue migration seeds Zoho from (proofs, frames offered), and no whole table", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_PRINT_CATALOGUE_MIGRATION_READ_COLUMNS) {
        for (const column of columns) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
            [table, column],
          );
          expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(true);
        }
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
      // The framing option's prices and the listing's description stay out of reach.
      for (const [table, column] of [
        ["shop_framing_option", "name"],
        ["shop_artwork", "description"],
      ] as const) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
          [table, column],
        );
        expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(false);
      }
    });
  });

  it("reads the Shop columns the catalogue dry run compares a print run with, and no whole Shop table", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_PRINT_CATALOGUE_READ_COLUMNS) {
        for (const column of columns) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
            [table, column],
          );
          expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(true);
        }
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
    });
  });

  it("has no privilege on consignor agreements, and only reads who consigned an item", async () => {
    await withWorkerClient(async (client) => {
      const column = async (table: string, name: string, privilege: string) =>
        (
          await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, $1, $2, $3) as allowed",
            [`public.${table}`, name, privilege],
          )
        ).rows[0]?.allowed;
      // LAX_Consignor (0416): the consignor and when it was set, never the reason or who set it.
      for (const name of ["register_id", "consignor", "party_id", "set_at"]) {
        expect(await column("artwork_consignor_link", name, "SELECT"), name).toBe(true);
      }
      for (const name of ["change_reason", "set_by", "id"]) {
        expect(await column("artwork_consignor_link", name, "SELECT"), name).toBe(false);
      }
      const writes = await client.query<{ allowed: boolean }>(
        "select has_any_column_privilege(current_user, 'public.artwork_consignor_link', 'INSERT, UPDATE, REFERENCES') as allowed",
      );
      expect(writes.rows[0]?.allowed).toBe(false);
      for (const table of ["consignor_agreement", "artwork_consignor_link"]) {
        const any = await client.query<{ allowed: boolean }>(
          "select has_any_column_privilege(current_user, $1, $2) as allowed",
          [
            `public.${table}`,
            table === "consignor_agreement"
              ? "SELECT, INSERT, UPDATE, REFERENCES"
              : "INSERT, UPDATE, REFERENCES",
          ],
        );
        expect(any.rows[0]?.allowed, table).toBe(false);
        for (const privilege of ["DELETE", "TRUNCATE", "TRIGGER"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(false);
        }
      }
    });
  });

  it("reads what the Bid accounting facts need, writes invoice.raised and starts a projector cursor", async () => {
    await withWorkerClient(async (client) => {
      const can = async (table: string, privilege: string) =>
        (
          await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          )
        ).rows[0]?.allowed;
      for (const table of [
        "bid_invoice",
        "bid_invoice_line",
        "payment",
        "payment_refund",
        "legal_entity",
        "legal_entity_invoice_details",
        "domain_events",
      ]) {
        expect(await can(table, "SELECT"), table).toBe(true);
      }
      // A settled "Pay several" payment: its total and the courier quotes charged with it. Read
      // only: the API settles groups, the books never change them.
      for (const table of ["payment_group", "payment_group_delivery"]) {
        expect(await can(table, "SELECT"), table).toBe(true);
        for (const privilege of ["INSERT", "UPDATE", "DELETE", "TRUNCATE"]) {
          expect(await can(table, privilege), `${table} ${privilege}`).toBe(false);
        }
      }
      // The worker raises invoices, and invoice.raised is written in the same transaction.
      expect(await can("domain_events", "INSERT")).toBe(true);
      // The accounting projector's cursor starts at the newest event the first time it runs.
      expect(await can("projector_state", "INSERT")).toBe(true);
      // While Books is switched off the cursor is moved to the newest event every tick, so the
      // events of that time are never projected when it is switched on again.
      expect(await can("projector_state", "UPDATE")).toBe(true);
    });
  });

  it("records the nightly Books status check: state by column, changes append-only, runs; never deletes", async () => {
    await withWorkerClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"];
      const updatableOf = async (table: string) => {
        const columns = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name::text,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'UPDATE') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        return columns.rows
          .filter((row) => row.allowed)
          .map((row) => row.column_name)
          .sort();
      };
      for (const [tables, columns] of [
        [WORKER_ACCOUNTING_BOOKS_STATUS_TABLES, WORKER_ACCOUNTING_BOOKS_STATUS_UPDATE_COLUMNS],
        [
          WORKER_ACCOUNTING_BOOKS_STATUS_RUN_TABLES,
          WORKER_ACCOUNTING_BOOKS_STATUS_RUN_UPDATE_COLUMNS,
        ],
      ] as const) {
        const rows = await readTablePrivileges(client, tables, privileges);
        // UPDATE is by column only, so the table-level check sees INSERT and SELECT.
        expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
        for (const table of tables) {
          expect(await updatableOf(table)).toEqual([...columns].sort());
        }
      }
      expect(await updatableOf("accounting_books_status")).not.toContain("document_id");
      const changes = await readTablePrivileges(
        client,
        WORKER_ACCOUNTING_BOOKS_STATUS_APPEND_ONLY_TABLES,
        privileges,
      );
      expectTablePrivileges(changes, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      expect(await updatableOf("accounting_books_status_change")).toEqual([]);
    });
  });

  it("records failed PDF fetches: inserts, reads and updates the counters, never the document id, never deletes", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(client, WORKER_ACCOUNTING_COPY_ATTEMPT_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
      ]);
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name::text,
                has_column_privilege(current_user, 'public.accounting_document_copy_attempt', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'accounting_document_copy_attempt'`,
      );
      const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(updatable.sort()).toEqual([...WORKER_ACCOUNTING_COPY_ATTEMPT_UPDATE_COLUMNS].sort());
      expect(updatable).not.toContain("document_id");
    });
  });

  it("creates and advances accounting documents, only adds to their history, and reads the switch", async () => {
    await withWorkerClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE"];
      const documents = await readTablePrivileges(
        client,
        WORKER_ACCOUNTING_DOCUMENT_TABLES,
        privileges,
      );
      // UPDATE is by column (below), so the table-level check sees only INSERT and SELECT.
      expectTablePrivileges(documents, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name::text,
                has_column_privilege(current_user, 'public.accounting_document', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'accounting_document'`,
      );
      const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(updatable.sort()).toEqual([...WORKER_ACCOUNTING_DOCUMENT_UPDATE_COLUMNS].sort());
      for (const fixed of [
        "payload",
        "net_pence",
        "vat_pence",
        "gross_pence",
        "product",
        "kind",
        "lax_reference",
        "legal_entity",
        "source_event_ref",
        "created_at",
      ]) {
        expect(updatable, fixed).not.toContain(fixed);
      }
      const history = await readTablePrivileges(
        client,
        WORKER_ACCOUNTING_APPEND_ONLY_TABLES,
        privileges,
      );
      expectTablePrivileges(history, (row) => row.privilege === "INSERT");
      const settings = await readTablePrivileges(client, WORKER_ACCOUNTING_READ_TABLES, privileges);
      expectTablePrivileges(settings, (row) => row.privilege === "SELECT");
    });
  });

  it("adds seller terms, re-prices only their figures, reads the finance settings and the agreements behind a lot", async () => {
    await withWorkerClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE"];
      const terms = await readTablePrivileges(
        client,
        SELLER_TERMS_INSERT_SELECT_TABLES,
        privileges,
      );
      expectTablePrivileges(terms, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      const settings = await readTablePrivileges(client, FINANCE_SETTING_READ_TABLES, privileges);
      expectTablePrivileges(settings, (row) => row.privilege === "SELECT");
      // Settlement re-prices a held sale over its row: the figures only, never what the row is for.
      for (const column of SELLER_TERMS_PROBE_COLUMNS) {
        const allowed = await client.query<{ allowed: boolean }>(
          `select has_column_privilege(current_user, 'public.sale_seller_terms', $1, 'UPDATE') as allowed`,
          [column],
        );
        expect(allowed.rows[0]?.allowed, column).toBe(
          (SELLER_TERMS_RECOMPUTE_UPDATE_COLUMNS as readonly string[]).includes(column),
        );
      }
      // The agreement is read column by column: the table-level check sees nothing, and only the
      // columns the rule needs are readable.
      const agreements = await readTablePrivileges(client, ["consignment_agreement"], privileges);
      expectTablePrivileges(agreements, () => false);
      for (const [table, wanted] of WORKER_SELLER_TERMS_READ_COLUMNS) {
        const columns = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        for (const column of columns.rows) {
          expect(column.allowed, `${table}.${column.column_name}`).toBe(
            (wanted as readonly string[]).includes(column.column_name),
          );
        }
      }
    });
  });

  it("reads re-offers and seller answers and updates only where a request or offer stands", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        [...WORKER_REOFFER_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      // UPDATE is granted by column, so the table-level check sees SELECT only.
      expectTablePrivileges(rows, (row) => row.privilege === "SELECT");
      for (const table of WORKER_REOFFER_TABLES) {
        const columns = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'UPDATE') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
        expect(updatable.sort(), table).toEqual([...WORKER_REOFFER_UPDATE_COLUMNS[table]].sort());
      }
      // Written out, so widening a grant is a visible change here and not only in the constant:
      // the status moves a sweep makes, a lapse (an answer given by the clock) and the reminder.
      const updatableOf = async (table: string) =>
        (
          await client.query<{ column_name: string }>(
            `select column_name from information_schema.columns
              where table_schema = 'public' and table_name = $1
                and has_column_privilege(current_user, 'public.' || $1, column_name, 'UPDATE')
              order by column_name`,
            [table],
          )
        ).rows.map((row) => row.column_name);
      expect(await updatableOf("lot_reoffer")).toEqual([
        "close_reason",
        "closed_by",
        "status",
        "updated_at",
      ]);
      expect(await updatableOf("seller_consent")).toEqual([
        "answered_at",
        "answered_by_user_id",
        "channel",
        "note",
        "preferred_next",
        "reminded_at",
        "status",
      ]);
    });
  });

  it("reads which buyer default is a lot's latest and what it decided, and nothing else of the defaults", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_REOFFER_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        expect(allowed.sort(), table).toEqual([...columns].sort());
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
    });
  });

  it("has no DML privileges on Identity and receiver-local tables", async () => {
    const cutover = await readUserReadCutoverFromEnv();
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(client, WORKER_DENY_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
      ]);
      expectTablePrivileges(rows, (row) =>
        row.table_name === "user" && row.privilege === "SELECT"
          ? !cutover.workerUserSelectRevoked
          : false,
      );
    });
  });

  it("has no privilege on the page cover pictures, which only the Bid API reads and writes", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["page_cover"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectUniformTablePrivileges(rows, false);
    });
  });

  it("reads the Shop enquiry columns the CRM Lead needs, and no other column of those tables", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_ENQUIRY_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        // Another read grant may add columns of the same table (the print group reads shop_artwork).
        expect(allowed.sort(), table).toEqual(grantedShopColumns(table));
        for (const column of columns) expect(allowed, `${table}.${column}`).toContain(column);
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
    });
  });

  it("reads the Shop columns a print group needs, and no whole Shop table", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_PRINT_GROUP_READ_COLUMNS) {
        for (const column of columns) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
            [table, column],
          );
          expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(true);
        }
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
    });
  });

  it("updates only the reason, source and created_at of a suppression, and cannot delete one", async () => {
    await withWorkerClient(async (client) => {
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name,
                has_column_privilege(current_user, 'public.email_suppression', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'email_suppression'`,
      );
      const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(updatable.sort()).toEqual([...WORKER_EMAIL_SUPPRESSION_UPDATE_COLUMNS].sort());
      const whole = await client.query<{ update: boolean; insert: boolean; del: boolean }>(
        `select has_table_privilege(current_user, 'public.email_suppression', 'UPDATE') as update,
                has_table_privilege(current_user, 'public.email_suppression', 'INSERT') as insert,
                has_table_privilege(current_user, 'public.email_suppression', 'DELETE') as del`,
      );
      expect(whole.rows[0]).toEqual({ update: false, insert: true, del: false });
    });
  });

  it("lifts an opt-out only through the definer function, and reads the lift record", async () => {
    await withWorkerClient(async (client) => {
      const result = await client.query<{ run: boolean; select: boolean; write: boolean }>(
        `select has_function_privilege(current_user, 'public.lift_zoho_campaigns_opt_out(text, timestamptz, boolean)', 'EXECUTE') as run,
                has_table_privilege(current_user, 'public.zoho_campaigns_optout_lift', 'SELECT') as select,
                (has_table_privilege(current_user, 'public.zoho_campaigns_optout_lift', 'INSERT')
                 or has_table_privilege(current_user, 'public.zoho_campaigns_optout_lift', 'UPDATE')) as write`,
      );
      expect(result.rows[0]).toEqual({ run: true, select: true, write: false });
    });
  });

  it("reads and writes the sealed Xero token columns, and may null the plaintext ones", async () => {
    await withWorkerClient(async (client) => {
      for (const column of [
        "access_token_sealed",
        "refresh_token_sealed",
        "access_token",
        "refresh_token",
      ]) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.xero_connection', $1, $2) as allowed",
            [column, privilege],
          );
          expect(result.rows[0]?.allowed, `${column} ${privilege}`).toBe(true);
        }
      }
    });
  });

  it("may run the buyer refund top-up function", async () => {
    await withWorkerClient(async (client) => {
      const result = await client.query<{ run: boolean }>(
        `select has_function_privilege(current_user, 'public.payment_refund_backfill_from_payout_lines(uuid)', 'EXECUTE') as run`,
      );
      expect(result.rows[0]).toEqual({ run: true });
    });
  });

  it("books Stripe fees and payouts least-privilege: reads accounts, appends balance rows, moves only the cursor and a day's report", async () => {
    await withWorkerClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"];
      const accounts = await readTablePrivileges(
        client,
        WORKER_STRIPE_ACCOUNT_READ_TABLES,
        privileges,
      );
      expectTablePrivileges(accounts, (row) => row.privilege === "SELECT");
      const ledger = await readTablePrivileges(
        client,
        WORKER_STRIPE_BALANCE_TXN_TABLES,
        privileges,
      );
      expectTablePrivileges(ledger, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      for (const [tables, columns] of [
        [WORKER_STRIPE_CURSOR_TABLES, WORKER_STRIPE_CURSOR_UPDATE_COLUMNS],
        [WORKER_RECONCILIATION_REPORT_TABLES, WORKER_RECONCILIATION_REPORT_UPDATE_COLUMNS],
      ] as const) {
        const whole = await readTablePrivileges(client, tables, privileges);
        expectTablePrivileges(whole, (row) => ["SELECT", "INSERT"].includes(row.privilege));
        for (const table of tables) {
          const all = await client.query<{ column_name: string; allowed: boolean }>(
            `select column_name,
                    has_column_privilege(current_user, 'public.' || $1, column_name, 'UPDATE') as allowed
               from information_schema.columns
              where table_schema = 'public' and table_name = $1`,
            [table],
          );
          const updatable = all.rows.filter((r) => r.allowed).map((r) => r.column_name);
          expect(updatable.sort(), table).toEqual([...columns].sort());
        }
      }
      // A Shop order's PaymentIntent stays unreadable: only the definer function answers which
      // order holds one.
      const fn = await client.query<{ allowed: boolean }>(
        "select has_function_privilege(current_user, 'public.accounting_stripe_shop_order(text)', 'EXECUTE') as allowed",
      );
      expect(fn.rows[0]?.allowed).toBe(true);
      const answer = await client.query<{ type: string; publicAllowed: boolean; column: boolean }>(
        `select pg_typeof(accounting_stripe_shop_order('pi_contract_none'))::text as type,
                has_function_privilege('public', 'public.accounting_stripe_shop_order(text)',
                                       'EXECUTE') as "publicAllowed",
                has_column_privilege(current_user, 'public.shop_order', 'stripe_payment_intent_id',
                                     'SELECT') as column`,
      );
      // It answers with an order id (uuid), never the PaymentIntent; PUBLIC cannot call it.
      expect(answer.rows[0]).toEqual({ type: "uuid", publicAllowed: false, column: false });
      // The same for an original sold directly in the Shop (migration 0389): the sale id only.
      const original = await client.query<{
        type: string;
        publicAllowed: boolean;
        column: boolean;
      }>(
        `select pg_typeof(accounting_stripe_shop_original_sale('pi_contract_none'))::text as type,
                has_function_privilege('public', 'public.accounting_stripe_shop_original_sale(text)',
                                       'EXECUTE') as "publicAllowed",
                has_column_privilege(current_user, 'public.shop_original_sale',
                                     'stripe_payment_intent_id', 'SELECT') as column`,
      );
      expect(original.rows[0]).toEqual({ type: "uuid", publicAllowed: false, column: false });
      // Which company a charge belongs to: the stored ids only, never an amount or a buyer.
      for (const [table, columns] of WORKER_STRIPE_ATTRIBUTION_READ_COLUMNS) {
        for (const column of columns) {
          const allowed = await client.query<{ allowed: boolean }>(
            `select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed`,
            [table, column],
          );
          expect(allowed.rows[0]?.allowed, `${table}.${column}`).toBe(true);
        }
      }
    });
  });

  it("reads the Shop order columns the Deal name needs, and no other column of those tables", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_ORDER_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        expect(allowed.sort(), table).toEqual(grantedShopColumns(table));
        for (const column of columns) expect(allowed, `${table}.${column}`).toContain(column);
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
    });
  });

  it("reads the Shop columns a paid order's invoice needs, never the address, and writes no Shop table", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_INVOICE_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        for (const column of columns) expect(allowed, `${table}.${column}`).toContain(column);
        expect(allowed.sort(), table).toEqual(grantedShopColumns(table));
        const whole = await readTablePrivileges(
          client,
          [table],
          ["SELECT", "INSERT", "UPDATE", "DELETE"],
        );
        expectUniformTablePrivileges(whole, false);
      }
      for (const column of [
        "delivery_line1",
        "delivery_postcode",
        "delivery_phone",
        "stripe_payment_intent_id",
      ]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.shop_order', $1, 'SELECT') as allowed",
          [column],
        );
        expect(result.rows[0]?.allowed, `shop_order.${column}`).toBe(false);
      }
      const phone = await client.query<{ allowed: boolean }>(
        "select has_column_privilege(current_user, 'public.shop_guest_customer', 'phone', 'SELECT') as allowed",
      );
      expect(phone.rows[0]?.allowed).toBe(false);
    });
  });

  it("reads the Shop columns the order fulfilment mirror needs, never the buyer, and writes no Shop table", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_SHOP_ORDER_FULFILMENT_READ_COLUMNS) {
        for (const column of columns) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
            [table, column],
          );
          expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(true);
        }
        const whole = await readTablePrivileges(client, [table], ["INSERT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
      }
      for (const [table, column] of [
        ["shop_framing_task", "assigned_to_subject_id"],
        ["shop_fulfilment", "storage_location"],
        ["shop_order_line", "pack_confirmed_by"],
      ] as const) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.' || $1, $2, 'SELECT') as allowed",
          [table, column],
        );
        expect(result.rows[0]?.allowed, `${table}.${column}`).toBe(false);
      }
    });
  });

  it("reads of the accounting history only which action a document holds and when it moved; appends, never changes", async () => {
    await withWorkerClient(async (client) => {
      for (const [table, columns] of WORKER_ACCOUNTING_HISTORY_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        expect(allowed.sort(), table).toEqual([...columns].sort());
        const whole = await readTablePrivileges(client, [table], ["SELECT", "UPDATE", "DELETE"]);
        expectUniformTablePrivileges(whole, false);
        const insert = await readTablePrivileges(client, [table], ["INSERT"]);
        expectUniformTablePrivileges(insert, true);
      }
    });
  });

  it("has the DML required by each product identity projection", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const privileges = await db.execute(sql`
      SELECT
        has_table_privilege(current_user, 'public.bid_user_profile', 'INSERT') AS can_insert,
        has_table_privilege(current_user, 'public.bid_user_profile', 'SELECT') AS can_select,
        has_table_privilege(current_user, 'public.bid_user_profile', 'UPDATE') AS can_update
    `);
    expect(privileges.rows[0]).toMatchObject({
      can_insert: true,
      can_select: true,
      can_update: true,
    });
    const shopPrivileges = await db.execute(sql`
      SELECT
        has_table_privilege(current_user, 'public.shop_user_profile', 'INSERT') AS can_insert,
        has_table_privilege(current_user, 'public.shop_user_profile', 'SELECT') AS can_select,
        has_table_privilege(current_user, 'public.shop_user_profile', 'UPDATE') AS can_update,
        has_table_privilege(current_user, 'public.shop_user_profile', 'DELETE') AS can_delete
    `);
    expect(shopPrivileges.rows[0]).toMatchObject({
      can_insert: true,
      can_select: true,
      can_update: true,
      can_delete: false,
    });
    const directoryPrivileges = await db.execute(sql`
      SELECT
        has_table_privilege(
          current_user,
          'public.bid_identity_directory',
          'INSERT'
        ) AS can_insert,
        has_table_privilege(
          current_user,
          'public.bid_identity_directory',
          'SELECT'
        ) AS can_select,
        has_table_privilege(
          current_user,
          'public.bid_identity_directory',
          'UPDATE'
        ) AS can_update,
        has_table_privilege(
          current_user,
          'public.bid_identity_directory',
          'DELETE'
        ) AS can_delete
    `);
    expect(directoryPrivileges.rows[0]).toMatchObject({
      can_insert: true,
      can_select: true,
      can_update: true,
      can_delete: true,
    });
  });

  it("can erase email-only alert subscribers on purge and prune its own alert topics, matches and digests", async () => {
    await withWorkerClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["bid_alert_subscriber", "visitor_sale_alert_subscriber"],
        ["SELECT", "DELETE"],
      );
      expectUniformTablePrivileges(rows, true);
      const topics = await readTablePrivileges(
        client,
        ["bid_alert_topic", "bid_alert_match", "bid_alert_digest"],
        ["SELECT", "DELETE"],
      );
      // The alert retention prune deletes stale topics, matches and digests; nothing else.
      expectUniformTablePrivileges(topics, true);
      const writes = await readTablePrivileges(
        client,
        ["bid_alert_topic", "bid_alert_match", "bid_alert_digest"],
        ["TRUNCATE"],
      );
      expectUniformTablePrivileges(writes, false);
    });
  });

  it("can lease domain_event_delivery and append domain_events", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const consumer = `contract-test-${randomUUID()}`;

    await db
      .transaction(async (tx) => {
        const [inserted] = await tx
          .insert(domainEvent)
          .values({
            aggregateType: "lot",
            aggregateId: randomUUID(),
            eventType: "lot.activated",
            payload: { probe: true },
            schemaVersion: 1,
            producer: "worker_app_role_contract",
          })
          .returning({ id: domainEvent.id });

        await tx.insert(domainEventDelivery).values({
          consumer,
          eventId: inserted.id,
          status: "pending",
        });
        await tx
          .update(domainEventDelivery)
          .set({ status: "succeeded", updatedAt: new Date() })
          .where(sql`${domainEventDelivery.consumer} = ${consumer}`);
        throw new Error("rollback_role_contract");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback_role_contract") throw err;
      });
  });

  it("can read payment rows (expire-stale-payments path)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    await db.select({ id: payment.id }).from(payment).limit(1);
  });

  it("can raise an invoice: payment, fulfilment and source-of-funds rows (lot end path)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const granted = await db.execute(sql`
      select
        has_table_privilege(current_user, 'payment', 'INSERT') as payment,
        has_table_privilege(current_user, 'lot_fulfilment', 'INSERT') as fulfilment_insert,
        has_table_privilege(current_user, 'lot_fulfilment', 'UPDATE') as fulfilment_update,
        has_table_privilege(current_user, 'source_of_funds', 'INSERT') as source_of_funds,
        has_table_privilege(current_user, 'payment', 'DELETE') as payment_delete,
        has_table_privilege(current_user, 'payment', 'TRUNCATE') as payment_truncate,
        has_table_privilege(current_user, 'lot_fulfilment', 'DELETE') as fulfilment_delete,
        has_table_privilege(current_user, 'lot_fulfilment', 'TRUNCATE') as fulfilment_truncate
    `);
    expect(granted.rows[0]).toEqual({
      payment: true,
      fulfilment_insert: true,
      fulfilment_update: true,
      source_of_funds: true,
      payment_delete: false,
      payment_truncate: false,
      fulfilment_delete: false,
      fulfilment_truncate: false,
    });
  });

  it("can read notification_outbox (lifecycle staging drain path)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    await db.select({ id: notificationOutbox.id }).from(notificationOutbox).limit(1);
  });

  it("can take row locks on lot (FOR UPDATE lifecycle path)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    await db.execute(sql`SELECT id FROM lot LIMIT 1 FOR UPDATE SKIP LOCKED`);
    expect(true).toBe(true);
  });

  it("can lock a lot row and raise its invoice and payment in the same transaction", async () => {
    // The invoice raise locks the lot first (FOR UPDATE, which needs UPDATE on the table) and
    // re-checks its winner before inserting, so a buyer default cannot slip in between.
    await withWorkerClient(async (client) => {
      await client.query("BEGIN");
      try {
        await client.query(
          "SELECT status, winner_id, buyer_legal_entity_id FROM lot LIMIT 1 FOR UPDATE",
        );
      } finally {
        await client.query("ROLLBACK");
      }
      const rows = await readTablePrivileges(
        client,
        ["bid_invoice", "bid_invoice_line", "payment"],
        ["INSERT"],
      );
      expectTablePrivileges(rows, () => true);
    });
  });

  it("can insert payout and payout_line for settlement (rolled back)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const entityRows = await db.execute(sql`SELECT id FROM legal_entity LIMIT 1`);
    const legalEntityId = (entityRows.rows[0] as { id?: string } | undefined)?.id;
    if (!legalEntityId) {
      if (process.env.WORKER_ROLE_CONTRACT_REQUIRED === "true") {
        expect.fail("seed legal_entity for worker role contract");
      }
      return;
    }

    await db
      .transaction(async (tx) => {
        const [po] = await tx
          .insert(payout)
          .values({
            legalEntityId,
            periodStart: new Date("2026-01-01"),
            periodEnd: new Date("2026-01-31"),
            grossAmount: "1.00",
            platformFee: "0.00",
            stripeFee: "0.00",
            netAmount: "1.00",
            currency: "GBP",
            // Not open: a seller has one open payout, and this entity may already have it.
            status: "in_transit",
          })
          .returning({ id: payout.id });
        await tx.insert(payoutLine).values({
          payoutId: po.id,
          paymentId: null,
          amount: "1.00",
          kind: "refund",
          note: "role_contract_probe",
        });
        throw new Error("rollback_role_contract");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback_role_contract") throw err;
      });
  });

  it("cannot insert into session (auth-only table)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    await expect(
      db.execute(sql`
        INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at)
        VALUES (${randomUUID()}, ${randomUUID()}, 'probe', NOW(), NOW(), NOW())
      `),
    ).rejects.toThrow();
  });

  it("cannot insert absentee_bid rows (worker updates only)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const probe = await db.execute(sql`
      SELECT l.id AS lot_id, d.subject_id AS user_id, le.id AS legal_entity_id
      FROM lot l
      CROSS JOIN bid_identity_directory d
      CROSS JOIN legal_entity le
      LIMIT 1
    `);
    const row = probe.rows[0] as
      | { lot_id?: string; user_id?: string; legal_entity_id?: string }
      | undefined;
    if (!row?.lot_id || !row.user_id || !row.legal_entity_id) {
      if (process.env.WORKER_ROLE_CONTRACT_REQUIRED === "true") {
        expect.fail("seed lot, user, and legal_entity for worker absentee contract probe");
      }
      return;
    }

    await expect(
      db.insert(absenteeBid).values({
        lotId: row.lot_id,
        userId: row.user_id,
        buyerLegalEntityId: row.legal_entity_id,
        maxAmount: "1.00",
        status: "scheduled",
      }),
    ).rejects.toThrow();
  });

  it("can insert bid with internal_placement_key (rolled back)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const probe = await db.execute(sql`
      SELECT l.id AS lot_id, d.subject_id AS user_id, le.id AS legal_entity_id
      FROM lot l
      CROSS JOIN bid_identity_directory d
      CROSS JOIN legal_entity le
      LIMIT 1
    `);
    const row = probe.rows[0] as
      | { lot_id?: string; user_id?: string; legal_entity_id?: string }
      | undefined;
    if (!row?.lot_id || !row.user_id || !row.legal_entity_id) {
      if (process.env.WORKER_ROLE_CONTRACT_REQUIRED === "true") {
        expect.fail("seed lot, user, and legal_entity for worker absentee contract probe");
      }
      return;
    }

    const lotId = row.lot_id;
    const bidderId = row.user_id;
    const buyerLegalEntityId = row.legal_entity_id;
    const placementKey = `contract:${randomUUID()}`;
    await db
      .transaction(async (tx) => {
        await tx.insert(bid).values({
          lotId,
          bidderId,
          subjectId: bidderId,
          buyerLegalEntityId,
          amount: "1.00",
          internalPlacementKey: placementKey,
        });
        throw new Error("rollback_role_contract");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback_role_contract") throw err;
      });
  });

  it("cannot delete bid rows", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const existing = await db.execute(sql`SELECT id FROM bid LIMIT 1`);
    const bidId = (existing.rows[0] as { id?: string } | undefined)?.id;
    if (!bidId) {
      expect(process.env.WORKER_ROLE_CONTRACT_REQUIRED).not.toBe("true");
      return;
    }
    await expect(db.execute(sql`DELETE FROM bid WHERE id = ${bidId}`)).rejects.toThrow();
  });

  it("can upsert lot_lifecycle_snapshot (rolled back)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const probe = await db.execute(sql`
      SELECT l.id AS lot_id
      FROM lot l
      LIMIT 1
    `);
    const lotId = (probe.rows[0] as { lot_id?: string } | undefined)?.lot_id;
    if (!lotId) {
      if (process.env.WORKER_ROLE_CONTRACT_REQUIRED === "true") {
        expect.fail("seed lot row for worker lifecycle snapshot contract probe");
      }
      return;
    }

    await db
      .transaction(async (tx) => {
        await tx
          .insert(lotLifecycleSnapshot)
          .values({
            lotId,
            currentStatus: "active",
            lastEventType: "lot.activated",
            lastEventAt: new Date(),
            attachedCount: 0,
            returnCount: 0,
          })
          .onConflictDoUpdate({
            target: lotLifecycleSnapshot.lotId,
            set: { lastEventType: "lot.activated", updatedAt: new Date() },
          });
        throw new Error("rollback_role_contract");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback_role_contract") throw err;
      });
  });

  it("can insert failed_jobs audit row (rolled back)", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
    const db = createDb(WORKER_URL!);
    const auditId = `contract:${randomUUID()}`;
    await db
      .transaction(async (tx) => {
        await tx.insert(failedJobs).values({
          id: auditId,
          originalQueue: "lot-lifecycle",
          originalJobId: "job-probe",
          originalJobName: "activate",
          payloadJson: "{}",
          errorMessage: "probe",
          attempts: 3,
          failedAt: new Date(),
        });
        throw new Error("rollback_role_contract");
      })
      .catch((err: unknown) => {
        if (!(err instanceof Error) || err.message !== "rollback_role_contract") throw err;
      });
  });
  it("reads every table the collection reminder sweeps and the lot facts they check use", async () => {
    // Only SELECT: the sweeps read, and email through the outbox. A table missing here makes every
    // reminder group fail with "permission denied", which the sweep logs and carries on from.
    const tables = [
      "lot",
      "lot_fulfilment",
      "sale",
      "venue",
      "collection_place",
      "collection_booking",
      "collection_booking_lot",
      "payment",
      "payment_refund_reconcile",
      "delivery_quote",
      "dispute_case",
      "dispute_case_candidate",
      "source_of_funds",
      "bid_user_profile",
      "bid_identity_directory",
      "legal_entity",
      "legal_entity_member",
      "email_outbox",
    ];
    await withWorkerClient(async (client) => {
      for (const table of tables) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, 'public.' || $1, 'SELECT') as allowed",
          [table],
        );
        expect(result.rows[0]?.allowed, table).toBe(true);
      }
    });
  });

  it("reads a declined quote's reason but cannot write it (0406)", async () => {
    await withWorkerClient(async (client) => {
      const can = async (privilege: string) =>
        (
          await client.query<{ allowed: boolean }>(
            "select has_column_privilege(current_user, 'public.delivery_quote', 'decline_reason', $1) as allowed",
            [privilege],
          )
        ).rows[0]?.allowed;
      expect(await can("SELECT")).toBe(true);
      expect(await can("UPDATE")).toBe(false);
      expect(await can("INSERT")).toBe(false);
    });
  });

  it("reads storage terms, extensions and waivers, and never the storage audit", async () => {
    const readable = [
      "collection_storage_terms",
      "collection_storage_extension",
      "collection_storage_waiver",
    ];
    await withWorkerClient(async (client) => {
      for (const table of [...readable, "collection_storage_audit"]) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, 'public.' || $1, $2) as allowed",
            [table, privilege],
          );
          expect(result.rows[0]?.allowed, `${table} ${privilege}`).toBe(
            readable.includes(table) && privilege === "SELECT",
          );
        }
      }
    });
  });
});

describe("worker_app role contract (static cutover gate)", () => {
  it("requires DATABASE_URL_WORKER in CI cutover jobs", () => {
    expect(
      process.env.CI === "true" && process.env.WORKER_ROLE_CONTRACT_REQUIRED === "true"
        ? Boolean(WORKER_URL)
        : true,
    ).toBe(true);
  });

  it("documents worker finance integration tables for migrate-roles", async () => {
    const {
      WORKER_FINANCE_INTEGRATION_TABLES,
      WORKER_DISPLAY_PAIRING_TABLES,
      WORKER_PAYOUT_SETTLEMENT_TABLES,
      WORKER_LEGAL_ENTITY_CONNECT_SETTLEMENT_COLUMNS,
    } = await import("./migrate-roles.js");
    expect(WORKER_FINANCE_INTEGRATION_TABLES).toContain("xero_connection");
    expect(WORKER_FINANCE_INTEGRATION_TABLES).toContain("payment_refund_reconcile");
    expect(WORKER_DISPLAY_PAIRING_TABLES).toContain("saleroom_display_pairing");
    expect(WORKER_PAYOUT_SETTLEMENT_TABLES).toEqual(["payout", "payout_line"]);
    expect(WORKER_LEGAL_ENTITY_CONNECT_SETTLEMENT_COLUMNS.length).toBeGreaterThan(0);
  });

  it("documents worker lifecycle absentee and bid grants for migrate-roles", async () => {
    const {
      WORKER_ABSENTEE_BID_TABLES,
      WORKER_BID_PLACEMENT_TABLES,
      WORKER_LIFECYCLE_READ_TABLES,
      WORKER_LIFECYCLE_SNAPSHOT_TABLES,
      WORKER_FAILED_JOBS_TABLES,
    } = await import("./migrate-roles.js");
    expect(WORKER_ABSENTEE_BID_TABLES).toEqual(["absentee_bid"]);
    expect(WORKER_BID_PLACEMENT_TABLES).toEqual(["bid"]);
    expect(WORKER_LIFECYCLE_READ_TABLES).toContain("watchlist");
    expect(WORKER_LIFECYCLE_READ_TABLES).toContain("saleroom_event");
    expect(WORKER_LIFECYCLE_SNAPSHOT_TABLES).toEqual(["lot_lifecycle_snapshot"]);
    expect(WORKER_FAILED_JOBS_TABLES).toEqual(["failed_jobs"]);
  });

  it("denies worker_app writes to auth session table (static grant model)", async () => {
    const { AUTH_FULL_TABLES, WORKER_DENY_TABLES } = await import("./migrate-roles.js");
    expect(AUTH_FULL_TABLES).toContain("session");
    expect(AUTH_FULL_TABLES).toContain("oidc_rp_session");
    expect(AUTH_FULL_TABLES).toContain("oidc_backchannel_logout_delivery");
    expect(AUTH_FULL_TABLES).toContain("ssf_stream");
    expect(WORKER_DENY_TABLES).toContain("oidc_rp_session");
    expect(WORKER_DENY_TABLES).toContain("ssf_stream");
    expect(WORKER_DENY_TABLES).toContain("bid_ssf_replay");
  });

  it("grants worker_app product profile projection tables", async () => {
    const { WORKER_PRODUCT_PROFILE_TABLES } = await import("./migrate-roles.js");
    expect(WORKER_PRODUCT_PROFILE_TABLES).toEqual([
      "shop_user_profile",
      "bid_user_profile",
      "bid_identity_directory",
    ]);
    expect(WORKER_PRODUCT_PROFILE_TABLES).not.toContain("shop_identity_session");
  });

  it("denies worker_app direct user reads after the directory cutover", async () => {
    const { WORKER_DENY_TABLES, WORKER_READ_TABLES } = await import("./migrate-roles.js");
    expect(WORKER_DENY_TABLES).toContain("user");
    expect(WORKER_READ_TABLES).not.toContain("user");
  });
});
