import pg from "pg";
import { describe, expect, it } from "vitest";
import {
  API_ACCOUNTING_COPY_READ_TABLES,
  API_ACCOUNTING_SETTING_TABLES,
  SHOP_ACCOUNTING_QUEUE_HISTORY_TABLES,
  SHOP_ACCOUNTING_QUEUE_READ_TABLES,
  SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS,
  SHOP_ACCOUNTING_READ_COLUMNS,
  SHOP_ARTWORK_CONSIGNOR_LINK_TABLES,
  SHOP_ARTWORK_LOCATION_MOVE_TABLES,
  SHOP_ARTWORK_LOCATION_TABLES,
  SHOP_COMMERCE_TABLES,
  SHOP_CONSIGNOR_AGREEMENT_TABLES,
  SHOP_CONSIGNOR_AGREEMENT_UPDATE_COLUMNS,
  SHOP_CRM_READ_TABLES,
  SHOP_DEMO_SEED_TARGET_READ_TABLES,
  SHOP_EMAIL_OUTBOX_TABLES,
  SHOP_GALLERY_SALE_TABLES,
  SHOP_PRODUCT_PROFILE_TABLES,
  SHOP_SOLD_ATTENTION_UPDATE_COLUMNS,
  SHOP_SSF_RECEIVER_TABLES,
  SHOP_SUBJECT_EXPORT_READ_TABLES,
  SHOP_ZOHO_BOOKS_SELECT_COLUMNS,
} from "./migrate-roles.js";
import {
  expectTablePrivileges,
  readTablePrivileges,
} from "./role-contract/table-privileges.test-helpers.js";
import { expectZohoBooksConnectionGrants } from "./role-contract/zoho-books-connection-privileges.test-helpers.js";
import { buildPgConnectionConfig } from "./ssl.js";

const SHOP_URL = process.env.DATABASE_URL_SHOP;
const OWNER_URL = process.env.DATABASE_URL_OWNER;
const { Client } = pg;

async function withShopClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  if (!SHOP_URL) throw new Error("DATABASE_URL_SHOP is required");
  const client = new Client(buildPgConnectionConfig(SHOP_URL));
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

type AccountingDocumentIds = {
  laxFailed: string;
  laxPending: string;
  auctionFailed: string;
  auctionPending: string;
};

/**
 * As the owner (shop_app cannot insert documents), add a failed and a queued document for each
 * company, hand their ids to `fn`, and remove them afterwards. `fn` must leave no history.
 */
async function withOwnerDocuments<T>(fn: (ids: AccountingDocumentIds) => Promise<T>): Promise<T> {
  const owner = new Client(buildPgConnectionConfig(OWNER_URL ?? ""));
  await owner.connect();
  const suffix = `shop-contract-${process.pid}-${Date.now()}`;
  const ids: string[] = [];
  const insert = async (product: "bid" | "shop", state: "failed" | "pending") => {
    const reference = `LAX-${product === "bid" ? "BID" : "SHOP"}-INV-${state}-${suffix}`;
    const result = await owner.query<{ id: string }>(
      `insert into accounting_document (product, legal_entity, kind, lax_reference,
         source_event_ref, payload, net_pence, vat_pence, gross_pence, provider, target_provider,
         target_mode, attempts, state, last_error_class)
       values ($1, case $1 when 'bid' then 'london_auction_xchange' else 'london_art_exchange' end,
         'invoice', $2, 'evt',
         jsonb_build_object('kind', 'invoice', 'reference', $2::text),
         100, 20, 120, 'books', 'books', 'dry_run', 1, $3,
         case $3 when 'failed' then 'contract_refused' else null end)
       returning id`,
      [product, reference, state],
    );
    const id = result.rows[0]?.id as string;
    ids.push(id);
    return id;
  };
  try {
    return await fn({
      laxFailed: await insert("shop", "failed"),
      laxPending: await insert("shop", "pending"),
      auctionFailed: await insert("bid", "failed"),
      auctionPending: await insert("bid", "pending"),
    });
  } finally {
    if (ids.length > 0) {
      await owner.query("delete from accounting_document where id = any($1::uuid[])", [ids]);
    }
    await owner.end();
  }
}

describe.skipIf(!SHOP_URL)("shop_app role contract", { timeout: 60_000 }, () => {
  it("reads only the five non-secret Zoho Books connection columns, never a sealed token", async () => {
    await withShopClient(async (client) => {
      await expectZohoBooksConnectionGrants(client, {
        select: SHOP_ZOHO_BOOKS_SELECT_COLUMNS,
        insert: [],
        update: [],
      });
      for (const token of [
        "refresh_token_sealed",
        "access_token_sealed",
        "access_token_expires_at",
      ]) {
        expect(SHOP_ZOHO_BOOKS_SELECT_COLUMNS as readonly string[]).not.toContain(token);
      }
    });
  });

  it("updates only the shop Sold-while-live columns, so it cannot re-point or reopen an item", async () => {
    await withShopClient(async (client) => {
      const rows = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name,
                has_column_privilege(current_user, 'public.artwork_register_sold_attention', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'artwork_register_sold_attention'`,
      );
      const allowed = rows.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(allowed.sort()).toEqual([...SHOP_SOLD_ATTENTION_UPDATE_COLUMNS].sort());
      for (const column of ["zoho_product_id", "register_id", "place"]) {
        expect(allowed, column).not.toContain(column);
      }
    });
  });

  it("keeps the location list without deleting from it, and only adds moves", async () => {
    await withShopClient(async (client) => {
      const expected: Record<string, Record<string, boolean>> = {};
      for (const table of SHOP_ARTWORK_LOCATION_TABLES)
        expected[table] = {
          SELECT: true,
          INSERT: true,
          UPDATE: true,
          DELETE: false,
          TRUNCATE: false,
        };
      for (const table of SHOP_ARTWORK_LOCATION_MOVE_TABLES)
        expected[table] = {
          SELECT: true,
          INSERT: true,
          UPDATE: false,
          DELETE: false,
          TRUNCATE: false,
        };
      for (const [table, privileges] of Object.entries(expected)) {
        for (const [privilege, allowed] of Object.entries(privileges)) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(allowed);
        }
      }
    });
  });

  it("adds agreements and consignors, changes only an agreement's status, and deletes neither", async () => {
    await withShopClient(async (client) => {
      const expected: Record<string, Record<string, boolean>> = {};
      for (const table of [
        ...SHOP_CONSIGNOR_AGREEMENT_TABLES,
        ...SHOP_ARTWORK_CONSIGNOR_LINK_TABLES,
      ])
        expected[table] = {
          SELECT: true,
          INSERT: true,
          UPDATE: false,
          DELETE: false,
          TRUNCATE: false,
        };
      for (const [table, privileges] of Object.entries(expected)) {
        for (const [privilege, allowed] of Object.entries(privileges)) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(allowed);
        }
      }
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name, has_column_privilege(current_user, 'public.consignor_agreement', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'consignor_agreement'
          order by column_name`,
      );
      const updatable = columns.rows.filter((row) => row.allowed).map((row) => row.column_name);
      expect(updatable.sort()).toEqual([...SHOP_CONSIGNOR_AGREEMENT_UPDATE_COLUMNS].sort());
    });
  });

  it("has only the required DML on the Shop profile", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_PRODUCT_PROFILE_TABLES) {
        for (const privilege of ["INSERT", "SELECT", "UPDATE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(true);
        }
        const deletePrivilege = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, $1, 'DELETE') as allowed",
          [`public.${table}`],
        );
        expect(deletePrivilege.rows[0]?.allowed, `${table}:DELETE`).toBe(
          table !== "shop_user_profile",
        );
      }
    });
  });

  it("is denied the buyer refund top-up function", async () => {
    await withShopClient(async (client) => {
      const result = await client.query<{ run: boolean }>(
        `select has_function_privilege(current_user, 'public.payment_refund_backfill_from_payout_lines(uuid)', 'EXECUTE') as run`,
      );
      expect(result.rows[0]).toEqual({ run: false });
    });
  });

  it("has no access to buyer refunds", async () => {
    await withShopClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        ["payment_refund"],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, () => false);
    });
  });

  it("has no access to the Zoho catalogue cut-over report, which only the worker's scripts keep (0412)", async () => {
    await withShopClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        [
          "zoho_catalogue_migration_run",
          "zoho_catalogue_migration_outcome",
          "zoho_catalogue_migration_journal",
          "zoho_catalogue_cutover_worker",
        ],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      expect(rows.length).toBeGreaterThan(0);
      expectTablePrivileges(rows, () => false);
    });
  });

  it("has no access to Bid delivery quotes or the reason staff decline one with (0406)", async () => {
    await withShopClient(async (client) => {
      for (const privilege of ["SELECT", "INSERT", "UPDATE"]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_column_privilege(current_user, 'public.delivery_quote', 'decline_reason', $1) as allowed",
          [privilege],
        );
        expect(result.rows[0]?.allowed, privilege).toBe(false);
      }
    });
  });

  it("cannot read Identity or Bid-owned tables", async () => {
    await withShopClient(async (client) => {
      for (const table of [
        "user",
        "session",
        "oauth_application",
        "oidc_rp_session",
        "oidc_backchannel_logout_delivery",
        "bid_user_profile",
        "ssf_stream",
        "ssf_delivery",
        "bid_ssf_replay",
      ]) {
        const result = await client.query<{ allowed: boolean }>(
          "select has_table_privilege(current_user, $1, 'SELECT') as allowed",
          [`public.${table}`],
        );
        expect(result.rows[0]?.allowed, table).toBe(false);
      }
    });
  });

  it.skipIf(!OWNER_URL)(
    "does not inherit default privileges on newly owner-created tables or sequences",
    async () => {
      const canary = `shop_default_privilege_canary_${process.pid}`;
      const sequence = `${canary}_id_seq`;
      const owner = new Client(buildPgConnectionConfig(OWNER_URL ?? ""));
      await owner.connect();
      try {
        await owner.query(
          `create table public."${canary}" (id bigint generated always as identity primary key)`,
        );
        await withShopClient(async (client) => {
          const tableResult = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, 'SELECT') as allowed",
            [`public.${canary}`],
          );
          expect(tableResult.rows[0]?.allowed).toBe(false);

          const sequenceResult = await client.query<{ allowed: boolean }>(
            "select has_sequence_privilege(current_user, $1, 'USAGE') as allowed",
            [`public.${sequence}`],
          );
          expect(sequenceResult.rows[0]?.allowed).toBe(false);
        });
      } finally {
        await owner.query(`drop table if exists public."${canary}" cascade`);
        await owner.end();
      }
    },
  );

  it("records, pays and cancels gallery sales, and never deletes one (0414)", async () => {
    await withShopClient(async (client) => {
      const rows = await readTablePrivileges(client, SHOP_GALLERY_SALE_TABLES, [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
      ]);
      expectTablePrivileges(rows, (row) => ["SELECT", "INSERT", "UPDATE"].includes(row.privilege));
    });
  });

  it("owns Shop commerce catalogue tables", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_COMMERCE_TABLES) {
        for (const privilege of ["INSERT", "SELECT", "UPDATE", "DELETE"]) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(true);
        }
      }
      const domainEventsInsert = await client.query<{ allowed: boolean }>(
        "select has_table_privilege(current_user, $1, 'INSERT') as allowed",
        ["public.domain_events"],
      );
      expect(domainEventsInsert.rows[0]?.allowed).toBe(true);
    });
  });

  it("alone reads and writes the release-alert send log's kept columns (0405)", async () => {
    const columns = [
      "kind",
      "announced_by",
      "matched_count",
      "emailed_count",
      "dropped_count",
      "dropped_reasons",
    ];
    await withShopClient(async (client) => {
      for (const column of columns) {
        for (const privilege of ["SELECT", "INSERT", "UPDATE"]) {
          const probe = async (role: string) =>
            (
              await client.query<{ allowed: boolean }>(
                `select has_column_privilege($1, 'public.shop_alert_announcement', $2, $3) as allowed`,
                [role, column, privilege],
              )
            ).rows[0]?.allowed;
          expect(await probe("shop_app"), `shop_app ${column}:${privilege}`).toBe(true);
          // The other application roles stay denied the alert tables as a whole.
          for (const role of ["api_app", "worker_app", "auth_app"]) {
            expect(await probe(role), `${role} ${column}:${privilege}`).toBe(false);
          }
        }
      }
    });
  });

  it("can enqueue shop transactional email outbox rows", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_EMAIL_OUTBOX_TABLES) {
        for (const privilege of ["INSERT", "SELECT"] as const) {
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

  it("reads the CRM integration's records without writing them", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_CRM_READ_TABLES) {
        for (const [privilege, allowed] of [
          ["SELECT", true],
          ["INSERT", false],
          ["UPDATE", false],
          ["DELETE", false],
        ] as const) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(allowed);
        }
      }
    });
  });

  it("reads the demo seed mark without being able to write it", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_DEMO_SEED_TARGET_READ_TABLES) {
        for (const [privilege, allowed] of [
          ["SELECT", true],
          ["INSERT", false],
          ["UPDATE", false],
          ["DELETE", false],
        ] as const) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(allowed);
        }
      }
    });
  });

  it("reads the shared mail tables for Download my data without writing them", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_SUBJECT_EXPORT_READ_TABLES) {
        for (const [privilege, allowed] of [
          ["SELECT", true],
          ["INSERT", false],
          ["UPDATE", false],
          ["DELETE", false],
        ] as const) {
          const result = await client.query<{ allowed: boolean }>(
            "select has_table_privilege(current_user, $1, $2) as allowed",
            [`public.${table}`, privilege],
          );
          expect(result.rows[0]?.allowed, `${table}:${privilege}`).toBe(allowed);
        }
      }
    });
  });

  it("owns only the Shop SSF replay ledger", async () => {
    await withShopClient(async (client) => {
      for (const table of SHOP_SSF_RECEIVER_TABLES) {
        for (const privilege of ["INSERT", "SELECT", "DELETE"]) {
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

  it("reads the invoice copy and source switch by column only, and changes neither", async () => {
    await withShopClient(async (client) => {
      for (const [table, columns] of SHOP_ACCOUNTING_READ_COLUMNS) {
        const all = await client.query<{ column_name: string; allowed: boolean }>(
          `select column_name,
                  has_column_privilege(current_user, 'public.' || $1, column_name, 'SELECT') as allowed
             from information_schema.columns
            where table_schema = 'public' and table_name = $1`,
          [table],
        );
        const allowed = all.rows.filter((row) => row.allowed).map((row) => row.column_name);
        expect(allowed.sort(), table).toEqual([...columns].sort());
      }
      // Never the email columns of a copy.
      const result = await client.query<{ allowed: boolean }>(
        "select has_column_privilege(current_user, 'public.accounting_document_copy', 'email_outbox_id', 'SELECT') as allowed",
      );
      expect(result.rows[0]?.allowed).toBe(false);
      const rows = await readTablePrivileges(
        client,
        [...API_ACCOUNTING_SETTING_TABLES, ...API_ACCOUNTING_COPY_READ_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE"],
      );
      expectTablePrivileges(rows, () => false);
    });
  });

  it("reads, requeues and releases accounting documents like the Bid API, and deletes nothing", async () => {
    await withShopClient(async (client) => {
      const rows = await readTablePrivileges(
        client,
        [...SHOP_ACCOUNTING_QUEUE_READ_TABLES],
        ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"],
      );
      // History: adding a row is its only write; the document has none at table level (its
      // UPDATE is by column, below).
      const history = new Set<string>(SHOP_ACCOUNTING_QUEUE_HISTORY_TABLES);
      expectTablePrivileges(
        rows,
        (row) =>
          row.privilege === "SELECT" || (row.privilege === "INSERT" && history.has(row.table_name)),
      );
      // The document: UPDATE on the requeue and release columns and no other.
      const columns = await client.query<{ column_name: string; allowed: boolean }>(
        `select column_name,
                has_column_privilege(current_user, 'public.accounting_document', column_name, 'UPDATE') as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'accounting_document'`,
      );
      expect(
        columns.rows
          .filter((row) => row.allowed)
          .map((row) => row.column_name)
          .sort(),
      ).toEqual([...SHOP_ACCOUNTING_QUEUE_UPDATE_COLUMNS].sort());
      const insert = await client.query<{ allowed: boolean }>(
        `select bool_or(has_column_privilege(current_user, 'public.accounting_document', column_name, 'INSERT')) as allowed
           from information_schema.columns
          where table_schema = 'public' and table_name = 'accounting_document'`,
      );
      expect(insert.rows[0]?.allowed).toBe(false);
      // The release is read and held through the definer function, as the Bid API does.
      const execute = await client.query<{ allowed: boolean }>(
        "select has_function_privilege(current_user, 'accounting_release_shop_order_basis(uuid)', 'EXECUTE') as allowed",
      );
      expect(execute.rows[0]?.allowed).toBe(true);
    });
  });
});

describe.skipIf(!SHOP_URL || !OWNER_URL)(
  "shop_app accounting guards (live)",
  { timeout: 60_000 },
  () => {
    const requeue = `update accounting_document set state = 'pending', attempts = 1,
        lease_token = null, lease_expires_at = null, settles_at = null, review_lookup = null,
        needs_review_reason = null, provider_id = null, provider_number = null, pdf_ref = null,
        mismatch_field = null, mismatch_difference_pence = null,
        last_error_class = 'contract_refused', updated_at = now()
      where id = $1`;
    const requeuedRow = `insert into accounting_document_event
        (document_id, action, from_state, to_state, attempts, detail, occurred_at)
      values ($1, 'requeue', 'failed', 'pending', 1, '{"requestedBy":"staff-1"}', now())`;

    it("refuses an UPDATE that sets a document to issued, a Books id or any state but pending", async () => {
      await withOwnerDocuments(async (docs) => {
        await withShopClient(async (client) => {
          await client.query("BEGIN");
          try {
            for (const [what, text] of [
              ["issued", "update accounting_document set state = 'issued' where id = $1"],
              [
                "issued with a Books id",
                `update accounting_document set state = 'issued', provider_id = 'ATTACKER-9'
                   where id = $1`,
              ],
              ["cancelled", "update accounting_document set state = 'cancelled' where id = $1"],
            ] as const) {
              expect(await probe(client, text, [docs.laxFailed]), what).toBe("42501");
            }
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    });

    it("requeues a London Art Exchange document and records who asked, and no one else's", async () => {
      await withOwnerDocuments(async (docs) => {
        await withShopClient(async (client) => {
          await client.query("BEGIN");
          try {
            expect(await probe(client, requeue, [docs.laxFailed]), "London Art Exchange").toBe(
              undefined,
            );
            expect(await probe(client, requeuedRow, [docs.laxFailed])).toBeUndefined();
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    });

    it("refuses to requeue a London Auction Xchange document, or to add history to one, at the database", async () => {
      await withOwnerDocuments(async (docs) => {
        await withShopClient(async (client) => {
          await client.query("BEGIN");
          try {
            // The same move that is allowed for London Art Exchange above.
            expect(await probe(client, requeue, [docs.auctionFailed]), "requeue").toBe("42501");
            // A queued document with a well-formed requeue row: only the company is wrong.
            expect(await probe(client, requeuedRow, [docs.auctionPending]), "history").toBe(
              "42501",
            );
            expect(await probe(client, requeuedRow, [docs.laxPending]), "own history").toBe(
              undefined,
            );
          } finally {
            await client.query("ROLLBACK");
          }
        });
      });
    });
  },
);
