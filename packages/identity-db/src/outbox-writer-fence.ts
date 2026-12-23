import { type SQL, sql } from "drizzle-orm";

/**
 * Lets a reader of the identity outbox know that every id up to a point is settled.
 *
 * An outbox id is taken when an insert starts, but the row only shows up when its transaction
 * commits, so a row with a smaller id can become visible after one with a larger id. Every insert
 * holds a row-exclusive lock on the outbox from before it takes its id until its transaction
 * ends. A reader that has read a batch can therefore list the sessions holding that lock and wait
 * for them: once they have finished, every id up to the end of the batch is either visible or
 * gone, and a writer that starts later gets a larger id. The reader then reads the batch again.
 *
 * Comparing a row's transaction id with the oldest open transaction does not give this guarantee,
 * because transaction ids are taken in a different order from outbox ids.
 */

/** Anything that can run a query and hand back rows: a drizzle database or transaction. */
export type OutboxFenceExecutor = {
  execute(query: SQL): Promise<{ rows: unknown[] }>;
};

/** A session that is writing to the outbox right now. */
export type OutboxWriter = {
  virtualTransaction: string;
  pid: number | null;
  /** How long its transaction has been open, when the database lets this role see it. */
  openForMs: number | null;
};

export type OutboxWriterFenceResult =
  | { settled: true }
  | { settled: false; blockers: readonly OutboxWriter[] };

export type OutboxWriterFenceOptions = {
  /** How long to wait for open writers before giving up. */
  waitMs?: number;
  /** How often to look again. */
  pollMs?: number;
  /** Clock and sleep are injectable so the wait can be tested without real time. */
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export type OutboxWriterFence = {
  /** The sessions, other than the caller's own, that are writing to the outbox right now. */
  openWriters(executor: OutboxFenceExecutor): Promise<OutboxWriter[]>;
  /**
   * Waits for the sessions that are writing now. Settled once none of them still holds the lock;
   * otherwise the ones still holding it when the wait ends.
   */
  settle(executor: OutboxFenceExecutor): Promise<OutboxWriterFenceResult>;
};

export const DEFAULT_OUTBOX_FENCE_WAIT_MS = 2_000;
export const DEFAULT_OUTBOX_FENCE_POLL_MS = 75;

type WriterRow = {
  virtualtransaction: string;
  pid: number | string | null;
  open_for_ms: number | string | null;
};

function toNumber(value: number | string | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function createOutboxWriterFence(options: OutboxWriterFenceOptions = {}): OutboxWriterFence {
  const waitMs = options.waitMs ?? DEFAULT_OUTBOX_FENCE_WAIT_MS;
  const pollMs = options.pollMs ?? DEFAULT_OUTBOX_FENCE_POLL_MS;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function openWriters(executor: OutboxFenceExecutor): Promise<OutboxWriter[]> {
    // Scoped to this database and the public table, and robust to a lock held by a session whose
    // backend id is unknown. `pg_stat_activity` shows another role's sessions only to a role that
    // may see them, so the age can be empty.
    const result = await executor.execute(sql`
      select l.virtualtransaction,
             l.pid,
             extract(epoch from (clock_timestamp() - a.xact_start)) * 1000 as open_for_ms
        from pg_locks l
        left join pg_stat_activity a on a.pid = l.pid
       where l.locktype = 'relation'
         and l.database = (select oid from pg_database where datname = current_database())
         and l.relation = 'public.identity_lifecycle_outbox'::regclass
         and l.mode = 'RowExclusiveLock'
         and l.granted
         and l.pid is distinct from pg_backend_pid()
    `);
    return (result.rows as WriterRow[]).map((row) => ({
      virtualTransaction: row.virtualtransaction,
      pid: toNumber(row.pid),
      openForMs: toNumber(row.open_for_ms),
    }));
  }

  async function settle(executor: OutboxFenceExecutor): Promise<OutboxWriterFenceResult> {
    const deadline = now() + waitMs;
    let blockers = await openWriters(executor);
    const waitingFor = new Set(blockers.map((w) => w.virtualTransaction));
    while (waitingFor.size > 0) {
      if (now() >= deadline) return { settled: false, blockers };
      await sleep(pollMs);
      blockers = (await openWriters(executor)).filter((w) => waitingFor.has(w.virtualTransaction));
      const stillOpen = new Set(blockers.map((w) => w.virtualTransaction));
      for (const id of [...waitingFor]) if (!stillOpen.has(id)) waitingFor.delete(id);
    }
    return { settled: true };
  }

  return { openWriters, settle };
}
