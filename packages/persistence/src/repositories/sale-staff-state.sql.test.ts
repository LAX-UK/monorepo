import { STAFF_SALE_BUCKETS } from "@auction/domain";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  saleIsAtgOwnedForStaffSql,
  saleIsAtgPrivateTestSql,
  saleNeedsSetupSql,
  saleStaffStateSql,
} from "./sale-staff-state.sql.js";

const dialect = new PgDialect();
const render = (condition: SQL) => dialect.sqlToQuery(condition);
const NOW = new Date("2026-12-13T18:00:00Z");

describe("saleStaffStateSql", () => {
  it("renders a predicate for every bucket", () => {
    const predicates = saleStaffStateSql(NOW);
    expect(Object.keys(predicates).sort()).toEqual([...STAFF_SALE_BUCKETS].sort());
    for (const bucket of STAFF_SALE_BUCKETS) {
      expect(render(predicates[bucket]).sql).toContain('"sale"."status"');
    }
  });

  it("splits a published ATG sale at its start time, bound to now", () => {
    const { upcoming, live } = saleStaffStateSql(NOW);
    expect(render(upcoming).sql).toContain('"sale"."start_time" >');
    expect(render(live).sql).toContain('"sale"."start_time" <=');
    expect(render(upcoming).params).toContain(NOW.toISOString());
  });

  it("keeps a sale ATG owns out of the Draft bucket", () => {
    expect(render(saleStaffStateSql(NOW).draft).sql).toContain("not (");
  });

  it("owns a test sale and a private test too: staff see their real state", () => {
    const owned = render(saleIsAtgOwnedForStaffSql()).sql;
    expect(owned).not.toContain("is_test");
    expect(owned).not.toContain("public_marketplace");
  });
});

describe("the other staff conditions", () => {
  it("finds private-test auctions by their distribution", () => {
    expect(render(saleIsAtgPrivateTestSql()).sql).toContain("public_marketplace");
  });

  it("needs setup leaves out what ATG owns or holds", () => {
    const sql = render(saleNeedsSetupSql()).sql;
    expect(sql).toContain("is distinct from 'closed'");
    expect(sql).toContain("<= al.closed_at");
  });

  it("needs setup names one reason only when asked", () => {
    const either = render(saleNeedsSetupSql()).sql;
    const noLots = render(saleNeedsSetupSql("no_lots")).sql;
    const noVenue = render(saleNeedsSetupSql("no_venue")).sql;
    expect(either).toContain("deleted_at is null");
    expect(either).toContain("trim(");
    expect(noLots).toContain("deleted_at is null");
    expect(noLots).not.toContain("trim(");
    expect(noVenue).toContain("trim(");
    expect(noVenue).not.toContain("deleted_at is null");
    // Whatever the reason, ATG's sales stay out.
    for (const sql of [either, noLots, noVenue]) expect(sql).toContain("<= al.closed_at");
  });
});
