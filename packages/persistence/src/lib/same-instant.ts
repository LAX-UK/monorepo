import { type AnyColumn, type SQL, sql } from "drizzle-orm";

/**
 * True when a timestamp column holds the given instant to the millisecond. Postgres keeps
 * microseconds (a default `now()`), a JS `Date` and the token an editor sends keep milliseconds, so
 * the column is cut to milliseconds before the comparison.
 */
export function sameInstantMs(column: AnyColumn, instant: Date): SQL {
  return sql`date_trunc('milliseconds', ${column}) = ${instant.toISOString()}::timestamptz`;
}
