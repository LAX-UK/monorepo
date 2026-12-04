import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { describe, expect, it } from "vitest";
import {
  filterSaleRegistrationsBySource,
  saleRegistrationsSourceFilters,
} from "./sale-registrations-tab.vm";

const row = (id: string, origin: AdminSaleRegistrationRow["origin"]) =>
  ({ id, origin }) as AdminSaleRegistrationRow;

const rows = [row("a", "requested"), row("b", "desk"), row("c", "automatic")];

describe("filterSaleRegistrationsBySource", () => {
  it("hides online bidders from the default view", () => {
    expect(filterSaleRegistrationsBySource(rows, "all").map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("looks across every source when searching, so an online bidder is found by name", () => {
    expect(
      filterSaleRegistrationsBySource(rows, "all", { searching: true }).map((r) => r.id),
    ).toEqual(["a", "b", "c"]);
  });

  it("still narrows to the chosen source while searching", () => {
    expect(
      filterSaleRegistrationsBySource(rows, "desk", { searching: true }).map((r) => r.id),
    ).toEqual(["b"]);
  });

  it.each([
    ["requested", ["a"]],
    ["desk", ["b"]],
    ["automatic", ["c"]],
  ] as const)("shows only the %s rows", (source, ids) => {
    expect(filterSaleRegistrationsBySource(rows, source).map((r) => r.id)).toEqual(ids);
  });
});

describe("saleRegistrationsSourceFilters", () => {
  it("names the four filters in order where the sale takes web bids", () => {
    expect(saleRegistrationsSourceFilters(true).map((o) => o.label)).toEqual([
      "All",
      "Requests",
      "Desk",
      "Online bidders",
    ]);
  });

  it("leaves out Online bidders where every bidder registers", () => {
    expect(saleRegistrationsSourceFilters(false).map((o) => o.label)).toEqual([
      "All",
      "Requests",
      "Desk",
    ]);
  });
});
