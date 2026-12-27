import { atgAuctionLink, sale, saleCategories } from "@auction/db/schema";
import { type SQL, ilike, or, sql } from "drizzle-orm";
import { containsPattern } from "../lib/like-pattern.js";

/**
 * The top-level categories (departments) each sale is filed under. A sale filed under "Rolex"
 * belongs to the department above it, "Watches", so both the department filter and the
 * department name search walk up from the sale's own categories to the root. `union` (not
 * `union all`) ends the walk even if the parent links ever loop.
 */
function saleDepartmentRoots(): SQL {
  return sql`with recursive up(id, parent_id, name) as (
    select c.id, c.parent_id, c.name
    from ${saleCategories} sc
    join category c on c.id = sc.category_id
    where sc.sale_id = ${sale.id}
    union
    select p.id, p.parent_id, p.name
    from category p
    join up on up.parent_id = p.id
  )
  select 1 from up where up.parent_id is null`;
}

/** Sales filed under any of these departments (top-level categories), directly or deeper. */
export function saleInDepartmentsSql(departmentIds: readonly string[]): SQL {
  return sql`exists (${saleDepartmentRoots()} and up.id in (${sql.join(
    departmentIds.map((id) => sql`${id}`),
    sql`, `,
  )}))`;
}

/**
 * Staff search over one sale: its title, the ATG auction id and the reference LAX sent with it,
 * and the name of its department. The typed text is bound and its `%`, `_` and `\` are escaped,
 * so it is always read as plain text.
 */
export function saleStaffSearchSql(text: string): SQL {
  const pattern = containsPattern(text);
  return or(
    ilike(sale.title, pattern),
    sql`exists (
      select 1 from ${atgAuctionLink} al
      where al.sale_id = ${sale.id}
        and (al.atg_auction_id ilike ${pattern} or al.atg_auction_reference ilike ${pattern})
    )`,
    sql`exists (${saleDepartmentRoots()} and up.name ilike ${pattern})`,
  ) as SQL;
}
