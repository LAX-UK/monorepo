import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { saleInDepartmentsSql, saleStaffSearchSql } from "./sale-search.sql.js";

const render = (condition: SQL) => new PgDialect().sqlToQuery(condition);

describe("saleStaffSearchSql", () => {
  it("searches the title, the ATG ids and the department name, all with ilike", () => {
    const { sql } = render(saleStaffSearchSql("rolex"));
    expect(sql).toContain('"sale"."title" ilike');
    expect(sql).toContain("al.atg_auction_id ilike");
    expect(sql).toContain("al.atg_auction_reference ilike");
    expect(sql).toContain("up.name ilike");
    // The department is the root of the sale's category chain.
    expect(sql).toContain("up.parent_id is null");
  });

  it("binds the typed text as a parameter and never writes it into the SQL", () => {
    const text = "x'; drop table sale; --";
    const { sql, params } = render(saleStaffSearchSql(text));
    expect(sql).not.toContain("drop table");
    expect(params.filter((p) => p === `%${text}%`)).toHaveLength(4);
  });

  it("reads % _ and \\ as ordinary characters", () => {
    const { params } = render(saleStaffSearchSql("50%_off\\"));
    expect(params).toContain("%50\\%\\_off\\\\%");
    expect(params).not.toContain("%50%_off\\%");
  });
});

describe("saleInDepartmentsSql", () => {
  it("matches the department at any depth, binding each id", () => {
    const ids = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
    const { sql, params } = render(saleInDepartmentsSql(ids));
    expect(sql).toContain("with recursive up");
    expect(sql).toContain("up.id in (");
    for (const id of ids) expect(params).toContain(id);
    expect(sql).not.toContain(ids[0] as string);
  });
});
