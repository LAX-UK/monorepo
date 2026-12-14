"use client";

import { MappedStatusBadge, defineStatusMap } from "@auction/ui/lax/status-badge";
import { KitSection, KitState } from "./kit-frame.js";

/** A shop order's statuses, as lax shop draws them. Fictional ids; unknown ones fall back. */
const ORDER = defineStatusMap({
  pending: { label: "Awaiting payment", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  packing: { label: "Being packed", tone: "info" },
  shipped: { label: "Shipped", tone: "info", shape: "dot" },
  delivered: { label: "Delivered", tone: "success" },
  refunded: { label: "Refunded", tone: "neutral" },
  failed: { label: "Payment failed", tone: "danger" },
});

/** An art enquiry's statuses. */
const ENQUIRY = defineStatusMap({
  received: { label: "Received", tone: "neutral" },
  replied: { label: "Replied", tone: "info" },
  reserved: { label: "Reserved for you", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
});

/** Account verification. */
const VERIFICATION = defineStatusMap({
  unverified: { label: "Not verified", tone: "warning" },
  checking: { label: "Checking", tone: "info", live: true },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Could not verify", tone: "danger" },
});

const ROWS: ReadonlyArray<{
  label: string;
  present: (status: string) => ReturnType<typeof ORDER>;
  statuses: readonly string[];
}> = [
  {
    label: "Shop order",
    present: ORDER,
    statuses: ["pending", "paid", "packing", "shipped", "delivered", "refunded", "failed"],
  },
  {
    label: "Art enquiry",
    present: ENQUIRY,
    statuses: ["received", "replied", "reserved", "closed"],
  },
  {
    label: "Account verification",
    present: VERIFICATION,
    statuses: ["unverified", "checking", "verified", "rejected"],
  },
];

export function SheetStatusMaps() {
  return (
    <KitSection
      id="client-kit-status-maps"
      title="Status badge maps"
      description="Each product maps its own statuses onto the shared badge with defineStatusMap, so tone, shape and words stay together. A status the map does not know falls back to a neutral, humanised label rather than breaking the page."
    >
      {ROWS.map((row) => (
        <KitState key={row.label} label={row.label}>
          <div className="flex flex-wrap gap-2">
            {row.statuses.map((status) => (
              <MappedStatusBadge key={status} status={status} present={row.present} />
            ))}
          </div>
        </KitState>
      ))}
      <KitState label="Unknown status">
        <MappedStatusBadge status="awaiting_customs" present={ORDER} />
      </KitState>
    </KitSection>
  );
}
