import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { type PoolErrorReporter, attachPoolErrorHandlers } from "./pg/pool-errors.js";
import { buildPgPoolConfig } from "./pg/pool.js";
import * as schema from "./schema/index.js";

const { Pool } = pg;

export type IdentityDb = NodePgDatabase<typeof schema>;

export function createIdentityDb(
  connectionString: string,
  onPoolError?: PoolErrorReporter,
): IdentityDb {
  const pool = attachPoolErrorHandlers(new Pool(buildPgPoolConfig(connectionString)), onPoolError);
  return drizzle(pool, { schema });
}

export function getIdentityPool(db: IdentityDb): pg.Pool {
  return (db as IdentityDb & { $client: pg.Pool }).$client;
}

/** Drain the underlying pg pool. Call during graceful shutdown. */
export async function closeIdentityDb(db: IdentityDb): Promise<void> {
  await getIdentityPool(db).end();
}
