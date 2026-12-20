import type { AdminOrderList } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import { ordersCsv } from "./order-list-csv";

type Row = AdminOrderList["items"][number];

function row(totalPence: number, overrides: Partial<Row> = {}): Row {
  return {
    orderId: "0b1c2d3e-0000-4000-8000-000000000001",
    reference: "LX-1001",
    buyerName: "Sample Buyer",
    buyerEmail: "buyer@example.test",
    buyerSubjectId: "subject-1",
    status: "paid",
    totalPence,
    fulfilment: "uk_insured_delivery",
    createdAt: "2026-12-01T10:00:00.000Z",
    paidAt: "2026-12-01T10:05:00.000Z",
    salesChannel: "shop",
    gallerySale: null,
    ...overrides,
  };
}

const HEADER =
  "Order,Buyer,Email,Status,Total,Created,Channel,Gallery sale,Payment method,Payment reference";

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

  it("writes the header and each whole row, including the created date and the channel", () => {
    expect(ordersCsv([row(1999)]).split("\n")).toEqual([
      HEADER,
      '"LX-1001","Sample Buyer","buyer@example.test","Paid","19.99","2026-12-01T10:00:00.000Z","lax shop","","",""',
    ]);
  });

  it("writes a gallery sale's channel, standing, payment method and reference", () => {
    const [, line] = ordersCsv([
      row(45000, {
        salesChannel: "gallery",
        gallerySale: {
          status: "sold",
          paymentMethod: "card_terminal",
          paymentReference: "TERM-77",
        },
      }),
    ]).split("\n");
    expect(line).toBe(
      '"LX-1001","Sample Buyer","buyer@example.test","Paid","450.00","2026-12-01T10:00:00.000Z","Gallery","Sold","Card terminal","TERM-77"',
    );
  });
});
