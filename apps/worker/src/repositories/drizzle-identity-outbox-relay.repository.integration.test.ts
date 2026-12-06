import { randomUUID } from "node:crypto";
import { closeDb, createDb, domainEvent, projectorState } from "@auction/db";
import { createOutboxWriterFence } from "@auction/identity-db/outbox-writer-fence";
import { eq, inArray, sql } from "drizzle-orm";
import type { Pool, PoolClient } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  DrizzleIdentityOutboxRelayRepository,
  IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR,
} from "./drizzle-identity-outbox-relay.repository.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/**
 * An outbox id is taken when the insert starts and the row appears when its transaction commits,
 * so a row with a smaller id can become visible after a row with a larger one. The relay must not
 * move past the smaller id before it shows up. Writers run as the owner; the relay runs as
 * `worker_app`.
 */
describe.skipIf(!ownerUrl || !workerUrl)("identity outbox relay (integration)", () => {
  const run = randomUUID().slice(0, 8);
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const owner = createDb(ownerUrl!);
  // biome-ignore lint/style/noNonNullAssertion: gated above
  const workerDb = createDb(workerUrl!);
  const ownerPool = (owner as unknown as { $client: Pool }).$client;
  const quickRelay = new DrizzleIdentityOutboxRelayRepository(
    workerDb,
    createOutboxWriterFence({ waitMs: 200, pollMs: 10 }),
  );
  const patientRelay = new DrizzleIdentityOutboxRelayRepository(
    workerDb,
    createOutboxWriterFence({ waitMs: 10_000, pollMs: 10 }),
  );
  const clients: PoolClient[] = [];
  const subjects: string[] = [];
  let savedCursor = 0;
  let caseNumber = 0;

  async function writer(): Promise<PoolClient> {
    const client = await ownerPool.connect();
    clients.push(client);
    return client;
  }

  async function insertRow(client: PoolClient, subject: string): Promise<void> {
    await client.query(
      `INSERT INTO identity_lifecycle_outbox
         (aggregate_type, aggregate_id, event_type, payload, producer)
       VALUES ('user', $1, 'user.lax_auctions_joined', $2::jsonb, 'apps/auth')`,
      [
        subject,
        JSON.stringify({ schemaVersion: 1, subjectId: subject, joinedAt: "2027-01-11T09:00:00Z" }),
      ],
    );
  }

  function newSubject(): string {
    const id = `relay-race-${run}-${caseNumber++}-${randomUUID().slice(0, 4)}`;
    subjects.push(id);
    return id;
  }

  async function relayedFor(ids: readonly string[]): Promise<string[]> {
    const rows = await owner
      .select({ aggregateId: domainEvent.aggregateId })
      .from(domainEvent)
      .where(inArray(domainEvent.aggregateId, [...ids]))
      .orderBy(domainEvent.id);
    return rows.map((row) => row.aggregateId);
  }

  async function cursorNow(): Promise<number> {
    const [row] = await owner
      .select({ cursor: projectorState.lastProcessedEventId })
      .from(projectorState)
      .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
    return row?.cursor ?? 0;
  }

  /** Relays whatever else is waiting, so a case starts with nothing ahead of its own rows. */
  async function drain(): Promise<void> {
    for (let i = 0; i < 20; i++) {
      const result = await quickRelay.relayBatch();
      if (result.relayed === 0) return;
    }
  }

  beforeAll(async () => {
    // Start from the newest row, so a shared test database's older rows are not copied again.
    await owner
      .insert(projectorState)
      .values({ projectorName: IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR, lastProcessedEventId: 0 })
      .onConflictDoNothing();
    savedCursor = await cursorNow();
    await owner.execute(sql`
      update projector_state
         set last_processed_event_id = greatest(
           last_processed_event_id,
           coalesce((select max(id) from identity_lifecycle_outbox), 0)
         )
       where projector_name = ${IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR}
    `);
  });

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });

  afterAll(async () => {
    if (subjects.length > 0) {
      await owner.delete(domainEvent).where(inArray(domainEvent.aggregateId, subjects));
      await owner.execute(
        sql`delete from identity_lifecycle_outbox where aggregate_id in (${sql.join(
          subjects.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      );
    }
    await owner
      .update(projectorState)
      .set({ lastProcessedEventId: savedCursor })
      .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
    await closeDb(owner);
    await closeDb(workerDb);
  });

  it("allocates outbox ids one at a time, which the wait relies on", async () => {
    const result = await owner.execute<{ seqcache: string }>(sql`
      select seqcache::text from pg_sequence
       where seqrelid = pg_get_serial_sequence('identity_lifecycle_outbox', 'id')::regclass
    `);
    expect(result.rows[0]?.seqcache).toBe("1");
  });

  it("relays an earlier id that commits after a later one, in id order (earlier writer started later)", async () => {
    await drain();
    const earlier = newSubject();
    const later = newSubject();
    const a = await writer();
    const b = await writer();
    await b.query("BEGIN");
    await insertRow(b, earlier); // takes the smaller id, stays open
    await a.query("BEGIN");
    await insertRow(a, later);
    await a.query("COMMIT");

    const before = await cursorNow();
    const held = await quickRelay.relayBatch();
    expect(held.relayed).toBe(0);
    expect(await cursorNow()).toBe(before);
    expect(await relayedFor([earlier, later])).toEqual([]);

    await b.query("COMMIT");
    const result = await quickRelay.relayBatch();
    expect(result.relayed).toBe(2);
    expect(await relayedFor([earlier, later])).toEqual([earlier, later]);
  });

  it("relays it too when the earlier row's transaction has the larger transaction id", async () => {
    await drain();
    const earlier = newSubject();
    const later = newSubject();
    const a = await writer();
    const b = await writer();
    await a.query("BEGIN");
    await a.query("SELECT pg_current_xact_id()"); // a takes the smaller transaction id first
    await b.query("BEGIN");
    await insertRow(b, earlier); // b takes the smaller outbox id and the larger transaction id
    await insertRow(a, later);
    await a.query("COMMIT");

    expect((await quickRelay.relayBatch()).relayed).toBe(0);
    expect(await relayedFor([earlier, later])).toEqual([]);

    await b.query("COMMIT");
    expect((await quickRelay.relayBatch()).relayed).toBe(2);
    expect(await relayedFor([earlier, later])).toEqual([earlier, later]);
  });

  it("moves on when the open writer rolls back", async () => {
    await drain();
    const abandoned = newSubject();
    const kept = newSubject();
    const a = await writer();
    const b = await writer();
    await b.query("BEGIN");
    await insertRow(b, abandoned);
    await a.query("BEGIN");
    await insertRow(a, kept);
    await a.query("COMMIT");

    expect((await quickRelay.relayBatch()).relayed).toBe(0);
    await b.query("ROLLBACK");
    expect((await quickRelay.relayBatch()).relayed).toBe(1);
    expect(await relayedFor([abandoned, kept])).toEqual([kept]);
    expect((await quickRelay.relayBatch()).relayed).toBe(0);
  });

  it("waits for a writer that commits during the batch instead of skipping its row", async () => {
    await drain();
    const earlier = newSubject();
    const later = newSubject();
    const a = await writer();
    const b = await writer();
    await b.query("BEGIN");
    await insertRow(b, earlier);
    await a.query("BEGIN");
    await insertRow(a, later);
    await a.query("COMMIT");

    const relaying = patientRelay.relayBatch();
    await new Promise((resolve) => setTimeout(resolve, 150));
    await b.query("COMMIT");
    expect((await relaying).relayed).toBe(2);
    expect(await relayedFor([earlier, later])).toEqual([earlier, later]);
  });

  it("says who held the batch back and leaves the reason on the relay's state row", async () => {
    await drain();
    const held = newSubject();
    const b = await writer();
    await b.query("BEGIN");
    await insertRow(b, held);
    const a = await writer();
    await insertRow(a, newSubject()); // a later id, committed, so there is a batch to hold back

    const result = await quickRelay.relayBatch();
    expect(result.relayed).toBe(0);
    expect(result.blockedBy?.length).toBeGreaterThan(0);
    expect(result.blockedBy?.[0]?.virtualTransaction).toMatch(/^\d+\/\d+$/);
    const [state] = await owner
      .select({ lastError: projectorState.lastError })
      .from(projectorState)
      .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
    expect(state?.lastError).toContain("identity_outbox_relay_waiting_for_writers");

    await b.query("COMMIT");
    expect((await quickRelay.relayBatch()).relayed).toBeGreaterThanOrEqual(2);
    const [cleared] = await owner
      .select({ lastError: projectorState.lastError })
      .from(projectorState)
      .where(eq(projectorState.projectorName, IDENTITY_LIFECYCLE_OUTBOX_RELAY_PROJECTOR));
    expect(cleared?.lastError).toBeNull();
  });

  it("reports the age of the oldest row not yet copied, and nothing once caught up", async () => {
    await drain();
    expect(await quickRelay.oldestUnrelayedAt()).toBeNull();
    const a = await writer();
    await insertRow(a, newSubject());
    const oldest = await quickRelay.oldestUnrelayedAt();
    expect(oldest).toBeInstanceOf(Date);
    expect(Date.now() - (oldest as Date).getTime()).toBeLessThan(60_000);
    await drain();
    expect(await quickRelay.oldestUnrelayedAt()).toBeNull();
  });

  it("does not copy a row twice", async () => {
    await drain();
    const only = newSubject();
    const a = await writer();
    await insertRow(a, only);
    expect((await quickRelay.relayBatch()).relayed).toBe(1);
    expect((await quickRelay.relayBatch()).relayed).toBe(0);
    expect(await relayedFor([only])).toEqual([only]);
  });
});
