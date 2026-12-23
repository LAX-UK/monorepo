import { type SQL, sql } from "drizzle-orm";

/** Small SQL helpers shared by the readers behind the Bid admin home. */

export type Rows = Record<string, unknown>[];

export function rowsOf(result: unknown): Rows {
  return (Array.isArray(result) ? result : ((result as { rows?: Rows }).rows ?? [])) as Rows;
}

export const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));

export function list(values: readonly string[]): SQL {
  return values.length === 0
    ? sql`(NULL)`
    : sql`(${sql.join(
        values.map((v) => sql`${v}`),
        sql`, `,
      )})`;
}

/**
 * The first of the fourteen departments among a thing's categories (by sort order): the one
 * department each lot, sale or consignment is counted under.
 */
export function departmentOf(
  link: "lot_categories" | "sale_categories" | "submission_categories",
  idColumn: "lot_id" | "sale_id" | "submission_id",
  ownerId: SQL,
  departments: readonly string[],
): SQL {
  return sql`(
    SELECT c.slug FROM ${sql.raw(link)} lk
    JOIN category c ON c.id = lk.category_id
    WHERE lk.${sql.raw(idColumn)} = ${ownerId} AND c.slug IN ${list(departments)}
    ORDER BY lk.sort_order, c.slug
    LIMIT 1
  )`;
}
