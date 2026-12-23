import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const OWNER_URL = process.env.DATABASE_URL;
const HAS_DB = Boolean(OWNER_URL);

/** The owner's connection, its session opened as `role` (a superuser may set any role). */
async function connect(role?: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: OWNER_URL as string });
  await client.connect();
  if (role) await client.query(`set role ${role}`);
  return client;
}

/** The error a statement raises: its SQLSTATE, or null when it went through. */
async function codeOf(client: pg.Client, text: string, values: unknown[] = []) {
  try {
    await client.query(text, values);
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
}

const CHECK_VIOLATION = "23514";
const FK_VIOLATION = "23503";
const UNIQUE_VIOLATION = "23505";
const RESTRICT_VIOLATION = "23001";
const INSUFFICIENT_PRIVILEGE = "42501";

describe.skipIf(!HAS_DB)("migration 0447 direct bank refund rules (integration)", () => {
  let owner: pg.Client;
  let api: pg.Client;
  let worker: pg.Client;
  const tag = randomUUID().slice(0, 8);
  const requester = `dbr-req-${tag}`;
  const approver = `dbr-app-${tag}`;
  let paymentId: string;
  let sourceId: string;
  let entity: string;

  /** A credit note document of `gross` pence with its own reference. */
  async function creditNote(gross: number): Promise<string> {
    const id = randomUUID();
    await owner.query(
      `insert into accounting_document
         (id, product, legal_entity, kind, lax_reference, source_event_ref, payload,
          net_pence, vat_pence, gross_pence)
       values ($1, 'bid', 'london_auction_xchange', 'credit_note', $2, $3, '{}'::jsonb, $4, 0, $4)`,
      [id, `LAX-BID-CN-dbr${id.slice(0, 12)}`, `evt-${id}`, gross],
    );
    return id;
  }

  async function insertRefund(
    documentId: string,
    over: { amount?: number; sort?: string; last4?: string; key?: string; by?: string } = {},
  ) {
    return owner.query<{ id: string }>(
      `insert into direct_bank_refund
         (idempotency_key, payment_id, bank_source_id, sort_code, account_last4,
          credit_note_document_id, credit_note_reference, amount_pence, reason, requested_by)
       values ($1, $2, $3, $4, $5, $6, 'LAX-BID-CN-x', $7, 'Buyer paid twice, refund it', $8)
       returning id`,
      [
        over.key ?? `key-${randomUUID()}`,
        paymentId,
        sourceId,
        over.sort ?? "112233",
        over.last4 ?? "5678",
        documentId,
        over.amount ?? 1000,
        over.by ?? requester,
      ],
    );
  }

  beforeAll(async () => {
    owner = await connect();
    api = await connect("api_app");
    worker = await connect("worker_app");
    for (const id of [requester, approver]) {
      await owner.query(
        `insert into "user" (id, name, email, email_verified, created_at, updated_at)
         values ($1, $1, $2, true, now(), now())`,
        [id, `${id}@integration.test`],
      );
    }
    entity = (
      await owner.query<{ id: string }>(
        `insert into legal_entity (kind, subkind, display_name, created_by_user_id)
         values ('individual', 'private_collector', 'Buyer', $1) returning id`,
        [requester],
      )
    ).rows[0]?.id as string;
    const lotId = randomUUID();
    await owner.query(
      `insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
       values ($1, $2, 'Refund lot', 'english', 100, 100, now() - interval '40 days',
         now() - interval '20 days', 'ended', $3, $2)`,
      [lotId, entity, requester],
    );
    paymentId = randomUUID();
    await owner.query(
      `insert into payment (id, lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id,
         amount, platform_fee, status)
       values ($1, $2, $3, $4, $4, 100.00, 0, 'captured'::payment_status)`,
      [paymentId, lotId, requester, entity],
    );
    sourceId = (
      await api.query<{ id: string }>(
        `insert into payment_bank_source (payment_id, sort_code, account_number_sealed, account_last4, recorded_by)
         values ($1, '112233', 'v1:sealed-test-value', '5678', $2) returning id`,
        [paymentId, requester],
      )
    ).rows[0]?.id as string;
  });

  afterAll(async () => {
    await Promise.all([owner?.end(), api?.end(), worker?.end()]);
  });

  it("holds only a sealed number, a plain last four, and a six-digit sort code", async () => {
    const source = await owner.query(
      "select account_number_sealed, account_last4 from payment_bank_source where id = $1",
      [sourceId],
    );
    expect(source.rows[0]).toMatchObject({ account_last4: "5678" });
    expect(source.rows[0]?.account_number_sealed).toMatch(/^v1:/);
    // No plain account number column exists any more.
    const plain = await owner.query(
      `select 1 from information_schema.columns
        where table_name = 'payment_bank_source' and column_name = 'account_number'`,
    );
    expect(plain.rows).toEqual([]);
    const other = randomUUID();
    // Digits are validated in the domain, so the table checks only what it can: an envelope.
    for (const [sort, sealed, last4] of [
      ["12-34-56", "v1:x", "5678"],
      ["123456", "12345678", "5678"],
      ["123456", "v1:x", "56"],
    ] as const) {
      expect(
        await codeOf(
          owner,
          `insert into payment_bank_source (payment_id, sort_code, account_number_sealed, account_last4, recorded_by)
           values ($1, $2, $3, $4, $5)`,
          [other, sort, sealed, last4, requester],
        ),
      ).not.toBeNull();
    }
  });

  it("keeps one current source per payment, and a superseding row only while no refund is live", async () => {
    const lotId = randomUUID();
    const paid = randomUUID();
    await owner.query(
      `insert into lot (id, seller_legal_entity_id, title, auction_type, starting_price,
         current_price, start_time, end_time, status, winner_id, buyer_legal_entity_id)
       values ($1, $2, 'Source lot', 'english', 100, 100, now() - interval '40 days',
         now() - interval '20 days', 'ended', $3, $2)`,
      [lotId, entity, requester],
    );
    await owner.query(
      `insert into payment (id, lot_id, buyer_id, buyer_legal_entity_id, seller_legal_entity_id,
         amount, platform_fee, status)
       values ($1, $2, $3, $4, $4, 100.00, 0, 'captured'::payment_status)`,
      [paid, lotId, requester, entity],
    );
    const first = (
      await api.query<{ id: string }>(
        `insert into payment_bank_source (payment_id, sort_code, account_number_sealed, account_last4, recorded_by)
         values ($1, '112233', 'v1:a', '5678', $2) returning id`,
        [paid, requester],
      )
    ).rows[0]?.id as string;
    // A second current record is refused; marking the first superseded makes room for a correction.
    expect(
      await codeOf(
        api,
        `insert into payment_bank_source (payment_id, sort_code, account_number_sealed, account_last4, recorded_by)
         values ($1, '112233', 'v1:b', '1111', $2)`,
        [paid, approver],
      ),
    ).toBe(UNIQUE_VIOLATION);
    // The row is never rewritten, only marked.
    expect(
      await codeOf(api, "update payment_bank_source set sort_code = '999999' where id = $1", [
        first,
      ]),
    ).not.toBeNull();
    await api.query("update payment_bank_source set superseded_at = now() where id = $1", [first]);
    await expect(
      api.query(
        `insert into payment_bank_source (payment_id, sort_code, account_number_sealed, account_last4, recorded_by, supersedes_id)
         values ($1, '112233', 'v1:b', '1111', $2, $3)`,
        [paid, approver, first],
      ),
    ).resolves.toBeDefined();
  });

  it("holds the destination: a refund can only name the source's sort code and last four", async () => {
    const note = await creditNote(5000);
    await expect(insertRefund(note, { sort: "999999" })).rejects.toMatchObject({
      code: FK_VIOLATION,
    });
    await expect(insertRefund(note, { last4: "0000" })).rejects.toMatchObject({
      code: FK_VIOLATION,
    });
    await expect(insertRefund(note)).resolves.toBeDefined();
  });

  it("allows one direct bank refund per credit note and one per idempotency key", async () => {
    const note = await creditNote(5000);
    await insertRefund(note, { key: `same-${tag}` });
    await expect(insertRefund(note)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    const other = await creditNote(5000);
    await expect(insertRefund(other, { key: `same-${tag}` })).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it("never lets the requester approve, even by a direct update", async () => {
    const note = await creditNote(5000);
    const id = (await insertRefund(note)).rows[0]?.id as string;
    expect(
      await codeOf(
        api,
        `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now()
          where id = $1`,
        [id, requester],
      ),
    ).toBe(CHECK_VIOLATION);
    // The same update by someone else is the approval.
    expect(
      await codeOf(
        api,
        `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now()
          where id = $1`,
        [id, approver],
      ),
    ).toBeNull();
    // The owner cannot slip an approval past the same rule either.
    const second = (await insertRefund(await creditNote(5000))).rows[0]?.id as string;
    expect(
      await codeOf(
        owner,
        `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now()
          where id = $1`,
        [second, requester],
      ),
    ).toBe(CHECK_VIOLATION);
  });

  it("never lets the person who recorded the source account approve a refund to it", async () => {
    // The source above was recorded by the requester; make a request by someone else on a new note.
    const note = await creditNote(5000);
    const id = (await insertRefund(note, { by: approver })).rows[0]?.id as string;
    for (const client of [api, owner]) {
      expect(
        await codeOf(
          client,
          `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now()
            where id = $1`,
          [id, requester],
        ),
      ).toBe(CHECK_VIOLATION);
    }
  });

  it("withdraws a request before it is paid, frees its credit note, and keeps the row", async () => {
    const note = await creditNote(5000);
    const id = (await insertRefund(note)).rows[0]?.id as string;
    expect(
      await codeOf(
        api,
        `update direct_bank_refund set status = 'withdrawn', withdrawn_by = $2, withdrawn_at = now()
          where id = $1`,
        [id, approver],
      ),
    ).toBeNull();
    // The credit note is free again; the withdrawn row stays and cannot be deleted or revived.
    await expect(insertRefund(note)).resolves.toBeDefined();
    expect(await codeOf(api, "delete from direct_bank_refund where id = $1", [id])).not.toBeNull();
    expect(
      await codeOf(owner, "delete from direct_bank_refund where id = $1", [id]),
    ).not.toBeNull();
    expect(
      await codeOf(owner, "update direct_bank_refund set status = 'requested' where id = $1", [id]),
    ).not.toBeNull();
    // A withdrawal names who and when.
    const bare = (await insertRefund(await creditNote(5000))).rows[0]?.id as string;
    expect(
      await codeOf(owner, "update direct_bank_refund set status = 'withdrawn' where id = $1", [
        bare,
      ]),
    ).toBe(CHECK_VIOLATION);
  });

  it("goes requested, approved, recorded in that order, and never rewrites what was asked or approved", async () => {
    const note = await creditNote(5000);
    const id = (await insertRefund(note)).rows[0]?.id as string;
    // Not recorded straight from requested.
    expect(
      await codeOf(
        owner,
        `update direct_bank_refund set status = 'recorded', approved_by = $2, approved_at = now(),
           paid_on = current_date, recorded_by = $2, recorded_at = now() where id = $1`,
        [id, approver],
      ),
    ).toBe(RESTRICT_VIOLATION);
    await owner.query(
      `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now()
        where id = $1`,
      [id, approver],
    );
    for (const set of [
      "amount_pence = 1",
      "sort_code = '999999'",
      "reason = 'a different reason entirely'",
      "requested_by = 'someone-else'",
      "credit_note_reference = 'LAX-BID-CN-other'",
      "approved_by = requested_by",
    ]) {
      expect(
        await codeOf(owner, `update direct_bank_refund set ${set} where id = $1`, [id]),
        set,
      ).not.toBeNull();
    }
    // Back to requested is refused.
    expect(
      await codeOf(
        owner,
        `update direct_bank_refund set status = 'requested', approved_by = null, approved_at = null
          where id = $1`,
        [id],
      ),
    ).toBe(RESTRICT_VIOLATION);
    expect(
      await codeOf(
        api,
        `update direct_bank_refund set status = 'recorded', paid_on = current_date,
           recorded_by = $2, recorded_at = now() where id = $1`,
        [id, approver],
      ),
    ).toBeNull();
    expect(
      await codeOf(owner, "update direct_bank_refund set paid_on = '2000-01-01' where id = $1", [
        id,
      ]),
    ).toBe(RESTRICT_VIOLATION);
  });

  it("refuses a refund above its credit note's gross at commit, and allows exactly the gross", async () => {
    const note = await creditNote(5000);
    await owner.query("begin");
    await insertRefund(note, { amount: 5001 });
    expect(await codeOf(owner, "commit")).toBe(CHECK_VIOLATION);
    await owner.query("rollback");
    const ok = await creditNote(5000);
    await owner.query("begin");
    await insertRefund(ok, { amount: 5000 });
    expect(await codeOf(owner, "commit")).toBeNull();
  });

  it("records the books' answer only on a recorded refund, and only once", async () => {
    const id = (await insertRefund(await creditNote(5000))).rows[0]?.id as string;
    const answer = `update direct_bank_refund set books_outcome = 'refunded', books_settled_at = now(),
      books_rehearsal = false where id = $1`;
    expect(await codeOf(worker, answer, [id])).toBe(CHECK_VIOLATION);
    await owner.query(
      `update direct_bank_refund set status = 'approved', approved_by = $2, approved_at = now() where id = $1`,
      [id, approver],
    );
    await owner.query(
      `update direct_bank_refund set status = 'recorded', paid_on = current_date,
         recorded_by = $2, recorded_at = now() where id = $1`,
      [id, approver],
    );
    expect(await codeOf(worker, answer, [id])).toBeNull();
    expect(await codeOf(worker, answer, [id])).toBe(RESTRICT_VIOLATION);
  });

  it("keeps the audit append-only for every role, and never lets an application role truncate it", async () => {
    const id = (await insertRefund(await creditNote(5000))).rows[0]?.id as string;
    const inserted = await api.query<{ id: string }>(
      `insert into direct_bank_refund_audit (refund_id, action, actor_id, detail)
       values ($1, 'requested', $2, '{"endingIn":"5678"}'::jsonb) returning id`,
      [id, requester],
    );
    const auditId = inserted.rows[0]?.id as string;
    for (const client of [owner, api, worker]) {
      expect(
        await codeOf(
          client,
          "update direct_bank_refund_audit set action = 'approved' where id = $1",
          [auditId],
        ),
      ).not.toBeNull();
      expect(
        await codeOf(client, "delete from direct_bank_refund_audit where id = $1", [auditId]),
      ).not.toBeNull();
    }
    expect(await codeOf(owner, "truncate direct_bank_refund_audit")).not.toBeNull();
    expect(await codeOf(api, "truncate direct_bank_refund_audit")).toBe(INSUFFICIENT_PRIVILEGE);
  });

  it("keeps the sealed account number from the worker and from every refund row", async () => {
    expect(await codeOf(worker, "select account_number_sealed from payment_bank_source")).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await codeOf(worker, "select id from payment_bank_source")).toBe(INSUFFICIENT_PRIVILEGE);
    const columns = await owner.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_name in ('direct_bank_refund', 'direct_bank_refund_audit')
          and column_name like '%account_number%'`,
    );
    expect(columns.rows).toEqual([]);
  });

  it("lets api_app change only the approval and recording columns and never delete", async () => {
    const id = (await insertRefund(await creditNote(5000))).rows[0]?.id as string;
    expect(
      await codeOf(api, "update direct_bank_refund set amount_pence = 1 where id = $1", [id]),
    ).toBe(INSUFFICIENT_PRIVILEGE);
    expect(await codeOf(api, "delete from direct_bank_refund where id = $1", [id])).toBe(
      INSUFFICIENT_PRIVILEGE,
    );
    expect(await codeOf(owner, "delete from direct_bank_refund where id = $1", [id])).toBe(
      RESTRICT_VIOLATION,
    );
  });
});
