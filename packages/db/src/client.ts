import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema/index.js";
import { type PoolErrorReporter, attachPoolErrorHandlers, buildPgPoolConfig } from "./ssl.js";

const { Pool } = pg;

export type Database = NodePgDatabase<typeof schema>;

/**
 * The shared database handle. A connection error is reported (to `onPoolError`, by default one
 * line on stderr) and the broken connection replaced: it can no longer stop the process.
 */
export function createDb(connectionString: string, onPoolError?: PoolErrorReporter): Database {
  const pool = new Pool(buildPgPoolConfig(connectionString));
  return createDbFromPool(pool, onPoolError);
}

export function createDbFromPool(pool: pg.Pool, onPoolError?: PoolErrorReporter): Database {
  return drizzle(attachPoolErrorHandlers(pool, onPoolError), { schema });
}

/** Drain the underlying pg pool. Call during graceful shutdown. */
export async function closeDb(db: Database): Promise<void> {
  const pool = (db as Database & { $client: pg.Pool }).$client;
  await pool.end();
}
