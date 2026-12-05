import type { Pool, PoolClient } from "pg";

/** Where a connection error came from: an idle pooled client (the pool) or one in use (a client). */
export type PoolErrorSource = "pool" | "client";

/** Told of every connection error. Must not throw; what it is given holds no connection string or query. */
export type PoolErrorReporter = (
  error: { code: string | null; message: string },
  source: PoolErrorSource,
) => void;

/** The default: one structured line on stderr. */
export const logPoolError: PoolErrorReporter = (error, source) => {
  console.error(
    JSON.stringify({ event: "db_pool_error", source, code: error.code, message: error.message }),
  );
};

function describe(error: unknown): { code: string | null; message: string } {
  const code = (error as { code?: unknown } | null)?.code;
  return {
    code: typeof code === "string" ? code : null,
    // The text of a connection error names no query and no connection string.
    message: error instanceof Error ? error.message : String(error),
  };
}

/**
 * Makes a connection error unable to stop the process. node-postgres emits an error on the pool
 * when an idle client breaks, and on the client itself when one in use breaks between queries
 * (the database ended the session, the network dropped). With nothing listening, either is an
 * uncaught exception. Here both are reported and nothing else happens: the query that was running
 * still rejects as usual, and the pool throws the broken client away and opens a new one.
 */
export function attachPoolErrorHandlers<P extends Pick<Pool, "on">>(
  pool: P,
  report: PoolErrorReporter = logPoolError,
): P {
  // An idle client's error reaches both the pool and the client's own listener: one report.
  const reported = new WeakSet<object>();
  const safely = (error: unknown, source: PoolErrorSource) => {
    if (typeof error === "object" && error !== null) {
      if (reported.has(error)) return;
      reported.add(error);
    }
    try {
      report(describe(error), source);
    } catch {
      // Reporting must never be the thing that throws.
    }
  };
  pool.on("error", (error: Error) => safely(error, "pool"));
  pool.on("connect", (client: PoolClient) => {
    client.on("error", (error: Error) => safely(error, "client"));
  });
  return pool;
}
