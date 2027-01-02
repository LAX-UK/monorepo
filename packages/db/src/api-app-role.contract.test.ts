import pg from "pg";
import { describe, expect, it } from "vitest";
import { readUserReadCutoverFromEnv } from "./applied-user-read-cutover.js";
import {
  API_ACCOUNTING_BOOK_TODAY_COLUMNS,
  API_ACCOUNTING_RELEASE_COLUMNS,
  API_ACCOUNTING_REQUEUE_COLUMNS,
  API_ACCOUNTING_SETTING_TABLES,
  API_BID_BIDDING_SETTING_TABLES,
  API_DENY_TABLES,
  API_DIRECT_BANK_REFUND_TABLES,
  API_DIRECT_BANK_REFUND_UPDATE_COLUMNS,
  API_PAYOUT_COLUMN_UPDATE_TABLES,
  API_PAYOUT_FREE_UPDATE_TABLES,
  API_PAYOUT_RECORD_TABLES,
  API_PAYOUT_STATEMENT_TABLES,
  API_PRODUCT_PROFILE_TABLES,
  API_READ_TABLES,
  API_SALE_PADDLE_TABLES,
  API_SHOP_DELIVERY_READ_COLUMNS,
  API_SSF_RECEIVER_TABLES,
  API_STAFF_ACCESS_REQUEST_READ_COLUMNS,
  API_UNLINKED_ORIGINALS_READ_COLUMNS,
  API_ZOHO_BOOKS_INSERT_COLUMNS,
  API_ZOHO_BOOKS_SELECT_COLUMNS,
  API_ZOHO_BOOKS_UPDATE_COLUMNS,
  BID_LARGE_CONFIRMATION_USE_TABLES,
  FINANCE_SETTING_READ_TABLES,
  LAX_AUCTIONS_USE_TABLES,
  SELLER_TERMS_INSERT_SELECT_TABLES,
  SELLER_TERMS_RECOMPUTE_UPDATE_COLUMNS,
} from "./migrate-roles.js";
import {
  expectTablePrivileges,
  readTablePrivileges,
} from "./role-contract/table-privileges.test-helpers.js";
import { expectZohoBooksConnectionGrants } from "./role-contract/zoho-books-connection-privileges.test-helpers.js";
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

const API_URL = process.env.DATABASE_URL_API ?? process.env.API_APP_DATABASE_URL;
const OWNER_URL = process.env.DATABASE_URL_OWNER;
const { Client } = pg;

async function withApiClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  if (!API_URL) throw new Error("DATABASE_URL_API is required");
  const client = new Client(buildPgConnectionConfig(API_URL));
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Run one statement in a savepoint; returns the SQLSTATE it was refused with, if any. */
async function probe(
  client: pg.Client,
  text: string,
  values: unknown[],
): Promise<string | undefined> {
  await client.query("SAVEPOINT probe");
  try {
    await client.query(text, values);
    await client.query("RELEASE SAVEPOINT probe");
    return undefined;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT probe");
    return (error as { code?: string }).code;
  }
}

/**
 * As the owner, add a refused document and one the provider issued (the API role cannot insert
 * documents), hand their ids to `fn`, and remove them afterwards. `fn` must leave no history.
 */
async function withOwnerDocuments<T>(
  fn: (ids: {
    failed: string;
    issued: string;
    withheld: string;
    differs: string;
    parked: string;
    parkedCancelled: string;
    parkedShop: string;
    parkedDefaultNote: string;
    parkedCancelledInvoiceNote: string;
    parkedDeliveryNote: string;
    parkedOutsideStripeNote: string;
    parkedOutsideUkDeliveryNote: string;
  }) => Promise<T>,
): Promise<T> {
  const owner = new Client(buildPgConnectionConfig(OWNER_URL ?? ""));
  await owner.connect();
  const suffix = `contract-${process.pid}-${Date.now()}`;
  const insert = async (
    reference: string,
    state: "failed" | "issued" | "needs_review",
    lastErrorClass: string | null,
    providerId: string | null,
    reviewReason: string | null = null,
    product: "bid" | "shop" = "bid",
    kind: "invoice" | "credit_note" = "invoice",
  ) => {
    // A draft as the projection stores it: header, one line of 100 + 20 VAT, and its totals.
    const result = await owner.query<{ id: string }>(
      `insert into accounting_document (product, legal_entity, kind, lax_reference,
         source_event_ref, payload, net_pence, vat_pence, gross_pence, provider, target_provider,
         target_mode, attempts, state, last_error_class, provider_id, provider_number,
         review_lookup, needs_review_reason)
       values ($6, case $6 when 'bid' then 'london_auction_xchange' else 'london_art_exchange' end,
         $7, $1, 'evt',
         jsonb_build_object('kind', $7::text, 'reference', $1::text, 'product', $6::text,
           'entity', case $6 when 'bid' then 'london_auction_xchange' else 'london_art_exchange' end,
           'contactReference', case $6 when 'bid' then 'LAX-BID-CON-contract' else 'LAX-SHOP-CON-contract' end,
           'currency', 'GBP', 'issuedOn', '2031-11-14', 'dueOn', '2031-11-14',
           'number', 'LAX-INV-000001-D',
           'lines', jsonb_build_array(jsonb_build_object('role', 'delivery', 'quantity', 1,
             'unitNetPence', 100, 'vatPence', 20, 'treatment', 'outside_scope',
             'description', 'Delivery')),
           'totals', jsonb_build_object('netPence', 100, 'vatPence', 20, 'grossPence', 120)),
         100, 20, 120,
         'books', 'books', 'dry_run', 1, $2, $3, $4::text, case when $4::text is null then null else 'INV-1' end,
         case when $5::text is null then null else 'clear' end, $5::text)
       returning id`,
      [reference, state, lastErrorClass, providerId, reviewReason, product, kind],
    );
    const id = result.rows[0]?.id as string;
    ids.push(id);
    return id;
  };
  const ids: string[] = [];
  try {
    const failed = await insert(`LAX-BID-INV-f-${suffix}`, "failed", "contract_refused", null);
    const issued = await insert(`LAX-BID-INV-i-${suffix}`, "issued", null, "1");
    // The two review shapes the sender's withhold and read-back produce: nothing sent (requeueable),
    // and a provider document that is not ours (never requeueable).
    const withheld = await insert(
      `LAX-BID-INV-w-${suffix}`,
      "needs_review",
      null,
      null,
      "wrong organisation",
    );
    const differs = await insert(
      `LAX-BID-INV-d-${suffix}`,
      "needs_review",
      null,
      "2",
      "provider document differs from ours: reference",
    );
    // Parked for the accountant (a delivery invoice waiting on VAT): never sent, never tried again.
    const parked = await insert(
      `LAX-BID-INV-p-${suffix}`,
      "needs_review",
      null,
      null,
      "accounting_parked_vat_on_delivery",
    );
    // Parked because the invoice it pays was cancelled: released unchanged, never rebuilt.
    const parkedCancelled = await insert(
      `LAX-BID-INV-c-${suffix}`,
      "needs_review",
      null,
      null,
      "accounting_parked_invoice_cancelled",
    );
    // A Shop delivery outside the UK, parked for the accountant.
    const parkedShop = await insert(
      `LAX-SHOP-INV-s-${suffix}`,
      "needs_review",
      null,
      null,
      "accounting_parked_vat_on_outside_uk_delivery",
      "shop",
    );
    // Credit notes parked for an answer (0385): a buyer default's full credit (released since 0438),
    // one whose invoice was cancelled in the books, and a courier refund's with its delivery invoice.
    const parkedNote = (tag: string, reason: string) =>
      insert(
        `LAX-BID-CN-${tag}-${suffix}`,
        "needs_review",
        null,
        null,
        reason,
        "bid",
        "credit_note",
      );
    const parkedDefaultNote = await parkedNote("dft", "accounting_parked_buyer_default_treatment");
    const parkedCancelledInvoiceNote = await parkedNote(
      "cic",
      "accounting_parked_credited_invoice_cancelled",
    );
    const parkedDeliveryNote = await parkedNote("dlv", "accounting_parked_vat_on_delivery");
    // A Shop refund's credit note settled outside Stripe, parked until its account is named (0388).
    const parkedOutsideStripeNote = await insert(
      `LAX-SHOP-CN-out-${suffix}`,
      "needs_review",
      null,
      null,
      "accounting_parked_refund_outside_stripe",
      "shop",
      "credit_note",
    );
    // A Shop whole-order refund's credit note on its outside-UK delivery invoice, parked with it (0388).
    const parkedOutsideUkDeliveryNote = await insert(
      `LAX-SHOP-CN-oud-${suffix}`,
      "needs_review",
      null,
      null,
      "accounting_parked_vat_on_outside_uk_delivery",
      "shop",
      "credit_note",
    );
    return await fn({
      failed,
      issued,
      withheld,
      differs,
      parked,
      parkedCancelled,
      parkedShop,
      parkedDefaultNote,
      parkedCancelledInvoiceNote,
      parkedDeliveryNote,
      parkedOutsideStripeNote,
      parkedOutsideUkDeliveryNote,
    });
  } finally {
    if (ids.length > 0) {
      await owner.query("delete from accounting_document where id = any($1::uuid[])", [ids]);
    }
    await owner.end();
  }
}

describe.skipIf(!API_URL)("api_app role contract", { timeout: 60_000 }, () => {
  it("reads the ATG auction read columns the worker poll stores", async () => {
    await withApiClient(async (client) => {
      for (const column of [
        "remote_checked_at",
        "remote_published",
        "remote_approved",
        "remote_status_code",
        "remote_missing_at",
        "remote_starts_at",
        "remote_ends_at",
      ]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.atg_auction_link', $1, 'SELECT') as allowed",
          [column],
        );
        expect(result.rows[0]?.allowed, column).toBe(true);
      }
    });
  });

  it("deletes a draft and purges it: writes deleted_at and deletes the row (0408)", async () => {
    await withApiClient(async (client) => {
      for (const privilege of ["SELECT", "UPDATE"]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.item_submission', 'deleted_at', $1) as allowed",
          [privilege],
        );
        expect(result.rows[0]?.allowed, `deleted_at:${privilege}`).toBe(true);
      }
      // The probes themselves: the delete and the purge run (on no row) under api_app's grants.
      await expect(
        client.query(
          `update item_submission set deleted_at = now()
            where id = '00000000-0000-4000-8000-000000000000' and status = 'draft'`,
        ),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        client.query(
          `delete from item_submission
            where id = '00000000-0000-4000-8000-000000000000' and deleted_at < now()`,
        ),
      ).resolves.toMatchObject({ rowCount: 0 });
    });
  });

  it("declines a delivery quote: writes its reason and the audit event (0406)", async () => {
    await withApiClient(async (client) => {
      for (const privilege of ["SELECT", "UPDATE"]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.delivery_quote', 'decline_reason', $1) as allowed",
          [privilege],
        );
        expect(result.rows[0]?.allowed, `decline_reason:${privilege}`).toBe(true);
      }
      const audit = await client.query<{ allowed: boolean }>(
        "select has_table_privilege(current_user, 'public.domain_events', 'INSERT') as allowed",
      );
      expect(audit.rows[0]?.allowed).toBe(true);
      // The probe itself: the decline's own statement runs (on no row) under api_app's grants.
      await expect(
        client.query(
          `update delivery_quote set status = 'withdrawn', decline_reason = 'probe'
            where id = '00000000-0000-4000-8000-000000000000' and status = 'quoted'`,
        ),
      ).resolves.toMatchObject({ rowCount: 0 });
    });
  });

  it("has no privilege on consignor agreements or the consignor of an original", async () => {
    await withApiClient(async (client) => {
      for (const table of ["consignor_agreement", "artwork_consignor_link"]) {
        for (const privilege of [
          "SELECT",
          "INSERT",
          "UPDATE",
          "DELETE",
          "TRUNCATE",
          "REFERENCES",
          "TRIGGER",
        ]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(false);
        }
      }
    });
  });

  it("has no privilege on stock locations, so it cannot change or truncate the moves", async () => {
    await withApiClient(async (client) => {
      for (const table of ["artwork_location", "artwork_location_move"]) {
        for (const privilege of [
          "SELECT",
          "INSERT",
          "UPDATE",
          "DELETE",
          "TRUNCATE",
          "REFERENCES",
          "TRIGGER",
        ]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(false);
        }
      }
      // The probe itself: the statement that would wipe the history is refused by the grants.
      await expect(client.query("truncate artwork_location_move")).rejects.toMatchObject({
        code: "42501",
      });
    });
  });

  it("writes the sealed Zoho Books tokens but never reads them, and may disconnect a connection", async () => {
    await withApiClient(async (client) => {
      await expectZohoBooksConnectionGrants(client, {
        select: [...API_ZOHO_BOOKS_SELECT_COLUMNS],
        insert: [...API_ZOHO_BOOKS_INSERT_COLUMNS],
        update: [...API_ZOHO_BOOKS_UPDATE_COLUMNS],
        canDelete: true,
      });
    });
  });

  it("reads only the event id and status of the staff access inbox", async () => {
    await withApiClient(async (client) => {
      for (const [tableName, granted] of API_STAFF_ACCESS_REQUEST_READ_COLUMNS) {
        const table = await readTablePrivileges(
          client,
          [tableName],
          ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"],
        );
        expectTablePrivileges(table, () => false);
        const columns = await client.query<{ column_name: string; can_select: boolean }>(
          `select column_name::text,
                  has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'SELECT') as can_select
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [tableName],
        );
        const readable = columns.rows.filter((row) => row.can_select).map((row) => row.column_name);
        expect(readable.sort(), tableName).toEqual([...granted].sort());
      }
      // The open-request check's own shape.
      await client.query(
        `select 1 from domain_events e
          where not exists (
            select 1 from shop_staff_access_inbox i
             where i.event_id = e.id and i.status in ('completed', 'dead'))
          limit 1`,
      );
    });
  });

  it("can lock a lot row and raise its invoice and payment in the same transaction", async () => {
    // The invoice raise locks the lot first (FOR UPDATE, which needs UPDATE on the table) and
    // re-checks its winner before inserting, so a buyer default cannot slip in between.
    await withApiClient(async (client) => {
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

  it("reads only the artwork, artist and party columns the unlinked originals report needs", async () => {
    await withApiClient(async (client) => {
      for (const [tableName, granted] of API_UNLINKED_ORIGINALS_READ_COLUMNS) {
        // No table-level privilege: the shop tables stay denied as a whole.
        const table = await readTablePrivileges(
          client,
          [tableName],
          ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"],
        );
        expectTablePrivileges(table, () => false);
        const columns = await client.query<{
          column_name: string;
          can_select: boolean;
          can_write: boolean;
        }>(
          `select column_name::text,
                  has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'SELECT') as can_select,
                  has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'INSERT')
                    or has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'UPDATE')
                    or has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'REFERENCES') as can_write
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [tableName],
        );
        const readable = columns.rows.filter((row) => row.can_select).map((row) => row.column_name);
        expect(readable.sort(), tableName).toEqual([...granted].sort());
        expect(
          columns.rows.filter((row) => row.can_write).map((row) => row.column_name),
          tableName,
        ).toEqual([]);
      }
      // The report's own shape: the live originals with their artist's name, and the count.
      await client.query(
        `select a.id, a.title, p.display_name
           from shop_artwork a
           join shop_artist ar on a.artist_id = ar.id
           join shop_party p on ar.party_id = p.id
          where a.zoho_product_id is null and a.sales_channel = 'art' and a.run_kind is null
            and a.eligible_for_edition_allocation = false and a.published_at is not null
            and a.archived_at is null
          limit 1`,
      );
    });
  });

  it("reads only a Shop order's status and delivery columns (Release), never the buyer or the address", async () => {
    await withApiClient(async (client) => {
      for (const [tableName, granted] of API_SHOP_DELIVERY_READ_COLUMNS) {
        const table = await readTablePrivileges(
          client,
          [tableName],
          ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"],
        );
        expectTablePrivileges(table, () => false);
        const columns = await client.query<{
          column_name: string;
          can_select: boolean;
          can_write: boolean;
        }>(
          `select column_name::text,
                  has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'SELECT') as can_select,
                  has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'INSERT')
                    or has_column_privilege(current_user, format('public.%I', $1::text), column_name, 'UPDATE') as can_write
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [tableName],
        );
        const readable = columns.rows.filter((row) => row.can_select).map((row) => row.column_name);
        expect(readable.sort(), tableName).toEqual([...granted].sort());
        expect(columns.rows.filter((row) => row.can_write)).toEqual([]);
        for (const personal of [
          "identity_subject_id",
          "guest_customer_id",
          "delivery_line1",
          "total_pence",
        ]) {
          expect(readable, personal).not.toContain(personal);
        }
      }
      const lines = await readTablePrivileges(
        client,
        ["shop_order_line", "shop_guest_customer"],
        ["SELECT"],
      );
      expectTablePrivileges(lines, () => false);
    });
  });

  it("can read but not write the Bid identity directory", async () => {
    await withApiClient(async (client) => {
      const read = await client.query<{ allowed: boolean }>(
        "select has_table_privilege(current_user, 'public.bid_identity_directory', 'SELECT') as allowed",
      );
      expect(read.rows[0]?.allowed).toBe(true);
      for (const privilege of ["INSERT", "UPDATE", "DELETE"]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, 'public.bid_identity_directory', $1) as allowed",
          [privilege],
        );
        expect(result.rows[0]?.allowed, privilege).toBe(false);
      }
    });
  });

  it("reads accounting documents, requeues one by its state columns or releases a parked one, adds to its history, and only reads the switch", async () => {
    await withApiClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE"];
      const documents = await readTablePrivileges(client, ["accounting_document"], privileges);
      // UPDATE is by column (below), so the table-level check sees SELECT alone.
      expectTablePrivileges(documents, (row) => row.privilege === "SELECT");
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name::text,
                has_column_privilege(current_user, 'public.accounting_document', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'accounting_document'`,
      );
      const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(updatable.sort()).toEqual(
        [
          ...API_ACCOUNTING_REQUEUE_COLUMNS,
          ...API_ACCOUNTING_RELEASE_COLUMNS,
          ...API_ACCOUNTING_BOOK_TODAY_COLUMNS,
        ].sort(),
      );
      for (const fixed of ["kind", "lax_reference", "product", "provider", "target_mode"]) {
        expect(updatable, fixed).not.toContain(fixed);
      }
      const history = await readTablePrivileges(client, ["accounting_document_event"], privileges);
      expectTablePrivileges(history, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      const settings = await readTablePrivileges(client, API_ACCOUNTING_SETTING_TABLES, privileges);
      expectTablePrivileges(settings, (row) => row.privilege === "SELECT");
      const column = await client.query<{ allowed: boolean }>(
        `select has_column_privilege(current_user, 'public.accounting_source_setting', 'books_mode', 'UPDATE') as allowed`,
      );
      expect(column.rows[0]).toEqual({ allowed: false });
    });
  });

  it.skipIf(!OWNER_URL)(
    "can only requeue or release a document and record who asked: never forge an outcome, a Books id or history",
    async () => {
      await withOwnerDocuments(async (docs) => {
        const { failed, issued, withheld, differs, parked, parkedCancelled } = docs;
        await withApiClient(async (client) => {
          await client.query("BEGIN");
          try {
            const forbidden: [string, string, unknown[]][] = [
              [
                "forge an issued outcome with a Books id",
                `update accounting_document set state = 'issued', provider_id = 'ATTACKER-9',
                   provider_number = 'INV-FORGED', lease_token = null where id = $1`,
                [failed],
              ],
              [
                "set a Books document id while requeueing",
                `update accounting_document set state = 'pending', provider_id = '123',
                   provider_number = 'INV-1' where id = $1`,
                [failed],
              ],
              [
                "reset the attempts",
                `update accounting_document set state = 'pending', attempts = 0 where id = $1`,
                [failed],
              ],
              [
                "rewrite the last error",
                `update accounting_document set state = 'pending', last_error_class = null where id = $1`,
                [failed],
              ],
              [
                "move to any state but pending",
                `update accounting_document set state = 'cancelled' where id = $1`,
                [failed],
              ],
              [
                "requeue a document the provider already issued",
                `update accounting_document set state = 'pending', provider_id = null,
                   provider_number = null, pdf_ref = null where id = $1`,
                [issued],
              ],
              [
                "requeue a document whose provider document differs from ours",
                `update accounting_document set state = 'pending', provider_id = null,
                   provider_number = null, pdf_ref = null, review_lookup = null,
                   needs_review_reason = null where id = $1`,
                [differs],
              ],
              [
                "change the document while requeueing",
                `update accounting_document set state = 'pending', payload = '{"changed":true}'
                   where id = $1`,
                [failed],
              ],
              [
                "change the totals while requeueing",
                `update accounting_document set state = 'pending', gross_pence = 1 where id = $1`,
                [failed],
              ],
              [
                "add a history row of another kind",
                `insert into accounting_document_event
                   (document_id, action, from_state, to_state, attempts, detail, occurred_at)
                 values ($1, 'complete_sending', 'sending', 'issued', 1, '{"requestedBy":"not-real"}', now())`,
                [failed],
              ],
              [
                "add a requeue row for a document that was not requeued",
                `insert into accounting_document_event
                   (document_id, action, from_state, to_state, attempts, detail, occurred_at)
                 values ($1, 'requeue', 'failed', 'pending', 1, '{"requestedBy":"staff-1"}', now())`,
                [failed],
              ],
            ];
            for (const [what, text, values] of forbidden) {
              expect(await probe(client, text, values), what).toBe("42501");
            }

            // The real requeue, as the persistence layer writes it, and its history row.
            const requeue = `update accounting_document set state = 'pending', attempts = 1,
                lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
                needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
                mismatch_field = null, mismatch_difference_pence = null,
                last_error_class = 'contract_refused', updated_at = now()
              where id = $1`;
            expect(await probe(client, requeue, [failed])).toBeUndefined();
            const historyRow = (detail: string) =>
              probe(
                client,
                `insert into accounting_document_event
                   (document_id, action, from_state, to_state, attempts, detail, occurred_at)
                 values ($1, 'requeue', 'failed', 'pending', 1, $2::jsonb, now())`,
                [failed, detail],
              );
            expect(await historyRow("{}"), "without who asked").toBe("42501");
            expect(await historyRow('{"requestedBy":""}'), "with an empty actor").toBe("42501");
            expect(
              await historyRow('{"requestedBy":"staff-1","outcome":"issued"}'),
              "with anything beside who asked",
            ).toBe("42501");
            expect(await historyRow('{"requestedBy":"staff-1"}')).toBeUndefined();

            // A withheld send (nothing reached the provider) may be tried again, like a failure.
            const requeueWithheld = `update accounting_document set state = 'pending', attempts = 1,
                lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
                needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
                mismatch_field = null, mismatch_difference_pence = null, updated_at = now()
              where id = $1`;
            expect(await probe(client, requeueWithheld, [withheld])).toBeUndefined();

            // A parked document (waiting for the accountant, or for a person to decide) moves only
            // by the release clause: whether its reason is settled is the application's to decide
            // from the stored rows (the domain refuses to requeue it), the shape is the table's.
            // Release, its own clause: a parked document to pending. Only a parked delivery
            // invoice's draft may be replaced, under its own reference and for the same gross.
            const release = (set: string) =>
              `update accounting_document set state = 'pending',
                lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
                needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
                mismatch_field = null, mismatch_difference_pence = null, updated_at = now()${set}
              where id = $1`;
            const rebuilt = `, payload = payload || jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('role', 'delivery', 'quantity', 1, 'unitNetPence', 120, 'vatPence', 0, 'treatment', 'zero', 'description', 'Delivery')), 'totals', jsonb_build_object('netPence', 120, 'vatPence', 0, 'grossPence', 120)), net_pence = 120, vat_pence = 0`;
            expect(
              await probe(client, release(rebuilt), [parkedCancelled]),
              "rebuild a document parked for a cancelled invoice",
            ).toBe("42501");
            expect(
              await probe(
                client,
                release(
                  ", payload = jsonb_build_object('kind', 'invoice', 'reference', 'LAX-BID-INV-other')",
                ),
                [parked],
              ),
              "rebuild under another reference",
            ).toBe("42501");
            expect(
              await probe(client, release(`${rebuilt}, gross_pence = 121`), [parked]),
              "change what was charged",
            ).toBe("42501");
            expect(
              await probe(client, release(rebuilt), [failed]),
              "release what is not parked (a requeue may not change the document)",
            ).toBe("42501");
            expect(await probe(client, release(rebuilt), [parked])).toBeUndefined();
            expect(await probe(client, release(""), [parkedCancelled])).toBeUndefined();
            const releaseRow = (id: string, from: string, detail: string) =>
              probe(
                client,
                `insert into accounting_document_event
                   (document_id, action, from_state, to_state, attempts, detail, occurred_at)
                 values ($1, 'release', $2, 'pending', 1, $3::jsonb, now())`,
                [id, from, detail],
              );
            const released = '{"requestedBy":"staff-1","parked":"vat_on_delivery","rebuilt":true}';
            expect(
              await releaseRow(parked, "needs_review", '{"requestedBy":"staff-1"}'),
              "a release row without what was parked",
            ).toBe("42501");
            expect(
              await releaseRow(
                parked,
                "needs_review",
                '{"requestedBy":"staff-1","parked":"vat_on_delivery","rebuilt":true,"x":1}',
              ),
              "a release row with anything else",
            ).toBe("42501");
            expect(
              await releaseRow(parked, "failed", released),
              "a release from anything but a review",
            ).toBe("42501");
            expect(await releaseRow(parked, "needs_review", released)).toBeUndefined();
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    },
  );

  it.skipIf(!OWNER_URL)(
    "never moves a credit note parked until the accountant answers (cancelled invoice, courier refund), not even unchanged",
    async () => {
      await withOwnerDocuments(async (docs) => {
        await withApiClient(async (client) => {
          await client.query("BEGIN");
          try {
            const release = `update accounting_document set state = 'pending',
                lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
                needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
                mismatch_field = null, mismatch_difference_pence = null, updated_at = now()
              where id = $1`;
            for (const [what, id] of [
              ["a credit note whose invoice was cancelled", docs.parkedCancelledInvoiceNote],
              ["a courier refund's credit note", docs.parkedDeliveryNote],
              ["a Shop refund's credit note settled outside Stripe", docs.parkedOutsideStripeNote],
              [
                "a Shop credit note parked with its outside-UK delivery invoice",
                docs.parkedOutsideUkDeliveryNote,
              ],
            ] as const) {
              expect(await probe(client, release, [id]), what).toBe("42501");
              expect(
                await probe(
                  client,
                  "update accounting_document set updated_at = now() where id = $1",
                  [id],
                ),
                `${what}: any other move`,
              ).toBe("42501");
            }
            // A buyer default's credit note is released like any parked document (0438).
            expect(
              await probe(client, release, [docs.parkedDefaultNote]),
              "a buyer default's credit note",
            ).toBeUndefined();
            // The delivery invoices beside them are still released as before (0383's clause).
            expect(await probe(client, release, [docs.parked])).toBeUndefined();
            expect(await probe(client, release, [docs.parkedShop])).toBeUndefined();
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    },
  );

  it.skipIf(!OWNER_URL)(
    "releases a rebuilt delivery invoice (Bid and Shop) only with its header, a line total and totals that hold",
    async () => {
      await withOwnerDocuments(async ({ parked, parkedShop }) => {
        await withApiClient(async (client) => {
          await client.query("BEGIN");
          try {
            const release = (set: string) =>
              `update accounting_document set state = 'pending',
                lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
                needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
                mismatch_field = null, mismatch_difference_pence = null, updated_at = now()${set}
              where id = $1`;
            const line = (net: number, vat: number) =>
              `jsonb_build_object('role', 'delivery', 'quantity', 1, 'unitNetPence', ${net}, 'vatPence', ${vat}, 'treatment', 'zero', 'description', 'Delivery')`;
            const totals = (net: number, vat: number) =>
              `jsonb_build_object('netPence', ${net}, 'vatPence', ${vat}, 'grossPence', ${net + vat})`;
            /** A rebuild: new lines and totals, the header as stored with `header` merged over it. */
            const rebuild = (
              options: {
                header?: string;
                lines?: string;
                totals?: string;
                net?: number;
                vat?: number;
                gross?: number;
              } = {},
            ) =>
              release(
                `, payload = payload || jsonb_build_object('lines', ${options.lines ?? `jsonb_build_array(${line(120, 0)})`}, 'totals', ${options.totals ?? totals(120, 0)})${options.header ? ` || ${options.header}` : ""}, net_pence = ${options.net ?? 120}, vat_pence = ${options.vat ?? 0}${options.gross === undefined ? "" : `, gross_pence = ${options.gross}`}`,
              );
            for (const [label, id, other, company] of [
              ["Bid", parked, "LAX-BID-CON-other", "'london_art_exchange', 'product', 'shop'"],
              [
                "Shop",
                parkedShop,
                "LAX-SHOP-CON-other",
                "'london_auction_xchange', 'product', 'bid'",
              ],
            ] as const) {
              const refused: [string, string][] = [
                [
                  rebuild({ header: `jsonb_build_object('contactReference', '${other}')` }),
                  "another contact",
                ],
                [rebuild({ header: "jsonb_build_object('currency', 'EUR')" }), "another currency"],
                [
                  rebuild({ header: "jsonb_build_object('issuedOn', '2031-11-15')" }),
                  "another issue date",
                ],
                [
                  rebuild({ header: "jsonb_build_object('dueOn', '2031-12-15')" }),
                  "another due date",
                ],
                [
                  rebuild({ header: "jsonb_build_object('number', 'LAX-INV-999999-D')" }),
                  "another number",
                ],
                [
                  rebuild({
                    header: `jsonb_build_object('entity', ${company})`,
                  }),
                  "another company",
                ],
                [
                  release(
                    `, payload = (payload || jsonb_build_object('totals', ${totals(120, 0)})) - 'lines', net_pence = 120, vat_pence = 0`,
                  ),
                  "the lines dropped",
                ],
                [rebuild({ lines: "'[]'::jsonb" }), "no line"],
                [
                  rebuild({ lines: `jsonb_build_array(${line(100, 0)})` }),
                  "lines that do not add up to the gross",
                ],
                [
                  rebuild({
                    lines: `jsonb_build_array(jsonb_build_object('quantity', 'one', 'unitNetPence', 120, 'vatPence', 0))`,
                  }),
                  "a line that is not numbers",
                ],
                [
                  rebuild({
                    lines: `jsonb_build_array(${line(120, 0)}, jsonb_build_object('role', 'delivery', 'unitNetPence', 5, 'vatPence', 0))`,
                  }),
                  "an extra line missing its quantity",
                ],
                [
                  rebuild({ lines: `jsonb_build_array(${line(120, 0)}, '42'::jsonb)` }),
                  "an extra line that is not an object",
                ],
                [
                  release(
                    `, payload = (payload || jsonb_build_object('lines', jsonb_build_array(${line(120, 0)}))) - 'totals', net_pence = 120, vat_pence = 0`,
                  ),
                  "the totals removed",
                ],
                [
                  rebuild({
                    totals: `jsonb_build_object('netPence', '120', 'vatPence', 0, 'grossPence', 120)`,
                  }),
                  "a total that is a string",
                ],
                [
                  rebuild({ totals: totals(100, 20) }),
                  "payload totals that disagree with the columns",
                ],
                [rebuild({ net: 100, vat: 0 }), "net + VAT not equal to the gross"],
              ];
              for (const [statement, what] of refused) {
                expect(await probe(client, statement, [id]), `${label}: ${what}`).toBe("42501");
              }
              // The booking may move the split between net and VAT, consistently everywhere.
              expect(
                await probe(
                  client,
                  rebuild({
                    lines: `jsonb_build_array(${line(100, 20)})`,
                    totals: totals(100, 20),
                    net: 100,
                    vat: 20,
                  }),
                  [id],
                ),
                `${label}: a rebuild that holds`,
              ).toBeUndefined();
            }
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    },
  );

  it("adds seller terms, reads them, may re-price only their figures, and only reads the finance settings", async () => {
    await withApiClient(async (client) => {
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
    });
  });

  it("adds, reads and updates payout money records but never deletes one, and only adds and reads statements", async () => {
    await withApiClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"];
      const records = await readTablePrivileges(client, API_PAYOUT_RECORD_TABLES, privileges);
      // Only a seller's preference is updated freely; the other records only in their own columns.
      expectTablePrivileges(records, (row) =>
        row.privilege === "UPDATE"
          ? (API_PAYOUT_FREE_UPDATE_TABLES as readonly string[]).includes(row.table_name)
          : ["SELECT", "INSERT"].includes(row.privilege),
      );
      for (const [table, allowed] of API_PAYOUT_COLUMN_UPDATE_TABLES) {
        const columns = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'UPDATE') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        for (const column of columns.rows) {
          expect(column.allowed, `${table}.${column.column_name}`).toBe(
            (allowed as readonly string[]).includes(column.column_name),
          );
        }
      }
      const statements = await readTablePrivileges(client, API_PAYOUT_STATEMENT_TABLES, privileges);
      expectTablePrivileges(statements, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("adds and reads direct bank refunds, updates only their approval and recording columns, and never deletes", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(client, API_DIRECT_BANK_REFUND_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
      ]);
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name,
                has_column_privilege(current_user, 'public.direct_bank_refund', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'direct_bank_refund'`,
      );
      for (const column of columns.rows) {
        expect(column.allowed, column.column_name).toBe(
          (API_DIRECT_BANK_REFUND_UPDATE_COLUMNS as readonly string[]).includes(column.column_name),
        );
      }
    });
  });

  it("reads and updates the bidding settings, only adds and reads used confirmation tokens, and deletes neither", async () => {
    await withApiClient(async (client) => {
      const privileges = ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"];
      const settings = await readTablePrivileges(
        client,
        API_BID_BIDDING_SETTING_TABLES,
        privileges,
      );
      expectTablePrivileges(settings, (row) =>
        ["SELECT", "INSERT", "UPDATE"].includes(row.privilege),
      );
      const uses = await readTablePrivileges(client, BID_LARGE_CONFIRMATION_USE_TABLES, privileges);
      expectTablePrivileges(uses, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("records and reads LAX Auctions use, and never deletes or truncates it", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(client, LAX_AUCTIONS_USE_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
      ]);
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT", "UPDATE"].includes(row.privilege));
    });
  });

  it("adds, reads and releases paddle numbers but never deletes one", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(client, API_SALE_PADDLE_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
      ]);
      expectTablePrivileges(rows, (row) => row.privilege !== "DELETE");
    });
  });

  it("reads and writes the page cover pictures staff choose, as an ordinary Bid table", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["page_cover"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, () => true);
    });
  });

  it("reads and writes the sealed Xero token columns, and may null the plaintext ones", async () => {
    await withApiClient(async (client) => {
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
    await withApiClient(async (client) => {
      const result = await client.query<{ run: boolean }>(
        `select has_function_privilege(current_user, 'public.payment_refund_backfill_from_payout_lines(uuid)', 'EXECUTE') as run`,
      );
      expect(result.rows[0]).toEqual({ run: true });
    });
  });

  it("can provision product profiles but cannot delete them", async () => {
    await withApiClient(async (client) => {
      for (const table of API_PRODUCT_PROFILE_TABLES) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(true);
        }
        const deletion = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, $1, 'DELETE') as allowed",
          [`public.${table}`],
        );
        expect(deletion.rows[0]?.allowed, `${table}:DELETE`).toBe(false);
      }
    });
  });

  it("has CRUD privileges on Bid-owned user category interests", async () => {
    await withApiClient(async (client) => {
      const privileges = await client.query<{
        canSelect: boolean;
        canInsert: boolean;
        canUpdate: boolean;
        canDelete: boolean;
      }>(
        `select
           has_table_privilege(current_user, 'public.user_category_interest', 'SELECT') as "canSelect",
           has_table_privilege(current_user, 'public.user_category_interest', 'INSERT') as "canInsert",
           has_table_privilege(current_user, 'public.user_category_interest', 'UPDATE') as "canUpdate",
           has_table_privilege(current_user, 'public.user_category_interest', 'DELETE') as "canDelete"`,
      );

      expect(privileges.rows[0]).toEqual({
        canSelect: true,
        canInsert: true,
        canUpdate: true,
        canDelete: true,
      });
    });
  });

  it("has no DML privileges on the API deny-list", async () => {
    const cutover = await readUserReadCutoverFromEnv();
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(client, API_DENY_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
      ]);
      expectTablePrivileges(rows, (row) =>
        row.table_name === "user" && row.privilege === "SELECT"
          ? !cutover.apiUserSelectRevoked
          : false,
      );
    });
  });

  it("follows the applied 0161 user-read cutover", async () => {
    const cutover = await readUserReadCutoverFromEnv();
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["user"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) =>
        row.privilege === "SELECT" ? !cutover.apiUserSelectRevoked : false,
      );
    });
  });

  it("appends buyer refunds and reads them, never changing or removing one", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["payment_refund"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("appends refund reversals and reads them, never changing or removing one", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["stripe_refund_reversal"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("appends the closing-soon email record and reads it, never changing or removing a row", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["closing_soon_email_lot"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("creates, reads, changes and removes re-offers and seller answers", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["lot_reoffer", "seller_consent"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, () => true);
    });
  });

  it("appends the bank-transfer references and reads them, never changing or removing one", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["payment_transfer_reference"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("appends the storage audit and reads it, never changing or removing a row", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["collection_storage_audit"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT"].includes(row.privilege));
    });
  });

  it("changes storage terms, extensions and waivers as ordinary rows", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["collection_storage_terms", "collection_storage_extension", "collection_storage_waiver"],
        ["SELECT", "INSERT", "UPDATE"],
      );
      expectTablePrivileges(rows, () => true);
    });
  });

  it("holds inbound enquiry mail, reviews it by status only and deletes it on erasure, never rewriting it", async () => {
    await withApiClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["enquiry_inbound_quarantine"],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      // DELETE is the staff-run enquiry erasure path (anonymiseEnquiries); TRUNCATE and a
      // table-wide UPDATE stay refused.
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT", "DELETE"].includes(row.privilege));
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name::text,
                has_column_privilege(current_user, 'public.enquiry_inbound_quarantine', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'enquiry_inbound_quarantine'`,
      );
      expect(
        columns.rows
          .filter((row) => row.allowed)
          .map((row) => row.column_name)
          .sort(),
      ).toEqual(["reviewed_at", "reviewed_by_user_id", "status"]);
    });
  });

  it("owns only the Bid SSF replay ledger", async () => {
    await withApiClient(async (client) => {
      for (const table of API_SSF_RECEIVER_TABLES) {
        for (const privilege of ["SELECT", "INSERT", "DELETE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(true);
        }
        const update = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, $1, 'UPDATE') as allowed",
          [`public.${table}`],
        );
        expect(update.rows[0]?.allowed, `${table}:UPDATE`).toBe(false);
      }
    });
  });

  it("does not expose retired Bid-owned columns on user", async () => {
    await withApiClient(async (client) => {
      for (const column of [
        "role",
        "staff_role",
        "kyc_status",
        "aml_hold_status",
        "suspended_at",
        "mobile",
        "email_status",
      ]) {
        const result = await client.query<{ count: number }>(
          `select count(*)::int as count
           from information_schema.columns
           where table_schema = 'public'
             and table_name = 'user'
             and column_name = $1`,
          [column],
        );
        expect(result.rows[0]?.count, column).toBe(0);
      }
    });
  });

  it("cannot update Identity-owned user columns", async () => {
    await withApiClient(async (client) => {
      for (const column of [
        "name",
        "email",
        "email_verified",
        "image",
        "phone_number",
        "pending_new_email",
        "deletion_requested_at",
      ]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.user', $1, 'UPDATE') as allowed",
          [column],
        );
        expect(result.rows[0]?.allowed, column).toBe(false);
      }
    });
  });
});

describe("api_app role contract (static identity directory gate)", () => {
  it("keeps the directory read-only and denies direct user access by default", () => {
    expect(API_READ_TABLES).toContain("bid_identity_directory");
    expect(API_READ_TABLES).not.toContain("user");
    expect(API_DENY_TABLES).toContain("user");
    expect(API_PRODUCT_PROFILE_TABLES).not.toContain("bid_identity_directory");
  });
});
