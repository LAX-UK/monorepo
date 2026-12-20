import {
  GALLERY_PAYMENT_METHOD_LABELS,
  ORDER_CHANNEL_LABELS,
  gallerySaleStanding,
} from "@/server/domain/gallery-sale.vm";
import { ORDER_STATUS_LABELS, orderBuyerName, orderNumber } from "@/server/domain/order-list.vm";
import type { AdminOrderList, AdminOrderStatus } from "@auction/shop-contracts";
import { toDecimalAmount } from "@auction/staff-ui";

type OrderRow = AdminOrderList["items"][number];

/** The orders list as CSV text: one quoted line per order, totals as plain pounds and pence. */
export function ordersCsv(rows: readonly OrderRow[]): string {
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  // The channel, payment method and reference let finance match gallery sales to the terminal.
  const header = [
    "Order",
    "Buyer",
    "Email",
    "Status",
    "Total",
    "Created",
    "Channel",
    "Gallery sale",
    "Payment method",
    "Payment reference",
  ];
  const lines = rows.map((row) =>
    [
      orderNumber(row.orderId, row.reference),
      orderBuyerName(row),
      row.buyerEmail ?? "",
      ORDER_STATUS_LABELS[row.status as AdminOrderStatus] ?? row.status,
      toDecimalAmount(row.totalPence),
      row.createdAt,
      ORDER_CHANNEL_LABELS[row.salesChannel ?? "shop"],
      // Reserved, Sold, Refunded, Partly refunded or Cancelled: refunds are read from the order.
      gallerySaleStanding(row) ?? "",
      row.gallerySale?.paymentMethod
        ? GALLERY_PAYMENT_METHOD_LABELS[row.gallerySale.paymentMethod]
        : "",
      row.gallerySale?.paymentReference ?? "",
    ]
      .map(String)
      .map(quote)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
