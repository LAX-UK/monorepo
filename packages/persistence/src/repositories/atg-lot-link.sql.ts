import { ATG_ENDED_LOT_STATUS_CODES, ATG_SOLD_LOT_STATUS_CODE } from "@auction/types";
import { type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

type ColumnRef = SQL | AnyPgColumn;

/** SQL twin of `atgLotOutcome(...) === "sold"`: the sold flag, or ATG's sold status. */
export function atgLotSoldSql(sold: ColumnRef, status: ColumnRef): SQL {
  return sql`(${sold} = true or ${status} = ${ATG_SOLD_LOT_STATUS_CODE})`;
}

/** SQL twin of `atgLotOutcome(...) !== "open"`: sold, or one of ATG's ended statuses. */
export function atgLotEndedSql(sold: ColumnRef, status: ColumnRef): SQL {
  const codes = sql.join(
    ATG_ENDED_LOT_STATUS_CODES.map((code) => sql`${code}`),
    sql`, `,
  );
  return sql`(${atgLotSoldSql(sold, status)} or ${status} in (${codes}))`;
}
