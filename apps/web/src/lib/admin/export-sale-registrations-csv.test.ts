import type { AdminSaleRegistrationRow } from "@/lib/data/http/admin-sale-registrations.types";
import { describe, expect, it } from "vitest";
import { saleRegistrationsCsv } from "./export-sale-registrations-csv";

function row(overrides: Partial<AdminSaleRegistrationRow>): AdminSaleRegistrationRow {
  return {
    id: "reg-1",
    saleId: "sale-1",
    userId: "user-1",
    buyerLegalEntityId: "le-1",
    status: "approved",
    requestedAt: "2026-06-01T10:00:00.000Z",
    decidedAt: null,
    decidedByUserId: null,
    bidLimit: null,
    paddleNumber: 147,
    checkedInAt: null,
    kycStatus: "approved",
    laxNotes: null,
    rejectionReason: null,
    origin: "requested",
    userEmail: "ada@example.com",
    userName: "Ada Lovelace",
    buyerLegalEntityDisplayName: null,
    memberRole: null,
    ...overrides,
  };
}

describe("saleRegistrationsCsv", () => {
  it("adds a Source column after Status naming how each registration came about", () => {
    const csv = saleRegistrationsCsv([
      row({ id: "a", origin: "requested" }),
      row({ id: "b", origin: "desk" }),
      row({ id: "c", origin: "automatic" }),
    ]);
    const [header, ...lines] = csv.trim().split(/\r?\n/);

    const columns = (header ?? "").split(",");
    expect(columns.indexOf("Source")).toBe(columns.indexOf("Status") + 1);
    const sourceAt = columns.indexOf("Source");
    expect(lines.map((line) => line.split(",")[sourceAt])).toEqual(["Requested", "Desk", "Online"]);
  });
});
