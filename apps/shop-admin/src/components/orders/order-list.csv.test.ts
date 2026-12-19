import { describe, expect, it } from "vitest";
import { ordersCsv } from "./order-list.client";

type Rows = Parameters<typeof ordersCsv>[0];

function row(totalPence: number): Rows[number] {
  return {
    orderId: "0b1c2d3e-0000-4000-8000-000000000001",
    reference: "LX-1001",
    buyerName: "Sample Buyer",
    buyerEmail: "buyer@example.test",
    status: "paid",
    totalPence,
    createdAt: "2026-12-01T10:00:00.000Z",
    salesChannel: "shop",
    gallerySale: null,
  } as unknown as Rows[number];
}

describe("orders CSV export", () => {
  it("writes each total as plain pounds and pence, with no symbol or grouping", () => {
    const totals = [0, 5, 99, 100, 1999, 123456, 100000000].map((pence) => {
      const line = ordersCsv([row(pence)]).split("\n")[1] ?? "";
      return line.split(",")[4];
    });
    expect(totals).toEqual([
      '"0.00"',
      '"0.05"',
      '"0.99"',
      '"1.00"',
      '"19.99"',
      '"1234.56"',
      '"1000000.00"',
    ]);
  });

  it("keeps the header and the other columns as they were", () => {
    const [header, line] = ordersCsv([row(1999)]).split("\n");
    expect(header).toBe(
      "Order,Buyer,Email,Status,Total,Created,Channel,Gallery sale,Payment method,Payment reference",
    );
    expect(line?.startsWith('"LX-1001","Sample Buyer","buyer@example.test","Paid","19.99"')).toBe(
      true,
    );
  });
});
