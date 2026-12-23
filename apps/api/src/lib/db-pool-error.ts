import type { PoolErrorReporter } from "@auction/db";
import { Counter } from "prom-client";
import type { AppLogger } from "./logger.js";

export const dbPoolErrorTotal = new Counter({
  name: "db_pool_error_total",
  help: "Database connection errors that were handled: the connection was replaced and the process kept running",
  labelNames: ["source"] as const,
});

/** Counts and logs a connection error (its code and message only: no connection string, no query). */
export function createDbPoolErrorReporter(log: Pick<AppLogger, "error">): PoolErrorReporter {
  return (error, source) => {
    dbPoolErrorTotal.inc({ source });
    log.error(
      { event: "db_pool_error", source, code: error.code, message: error.message },
      "db_pool_error",
    );
  };
}
