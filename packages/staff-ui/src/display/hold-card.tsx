"use client";

import { Notice, PlainLink } from "@auction/ui/lax";
import type * as React from "react";
import { IssueList } from "./issue-list.js";
import { OpenInZohoButton, type OpenInZohoState } from "./open-in-zoho.js";
import { RelativeTime } from "./relative-time.js";

/** What a hold waits for before it can clear (design zoho-catalogue-master 3.3). */
export type HoldWaitsFor =
  | "zoho_edit"
  | "basket_closed"
  | "original_in_register"
  | "reservation_done";

/**
 * The line under a hold that clears by itself once LAX's own state changes. A hold that waits
 * for a Zoho edit has none: the row already says what to change in Zoho.
 */
export const HOLD_CLEARS_BY: Record<HoldWaitsFor, string | null> = {
  zoho_edit: null,
  basket_closed: "Clears by itself when the basket closes.",
  original_in_register: "Clears by itself when the original arrives from Zoho.",
  reservation_done: "Clears by itself when the reservation is completed or released.",
};

export const HOLD_CARD_TITLE = "Held: LAX is still using its earlier values";

/** One open hold: one field, one reason. */
export type HoldReason = {
  id: string;
  /** The Zoho field's API name, shown as the row's tag: `Total_Edition_Quantity`. */
  field: string;
  /**
   * What Zoho says, what LAX keeps and what to change, as one or more sentences:
   * "Edition size 20 is below the 24 numbers already allocated. LAX keeps 25. Change
   * Total_Edition_Quantity to 24 or more."
   */
  message: string;
  /** The value saved in Zoho, which LAX is not using. */
  zohoValue?: string | null;
  /** The value LAX keeps using until the hold clears. */
  laxValue?: string | null;
  waitsFor: HoldWaitsFor;
  /** When the hold opened (ISO). */
  openedAt: string;
};

function Values({ hold }: { hold: HoldReason }) {
  const parts: React.ReactNode[] = [];
  if (hold.zohoValue !== undefined) {
    parts.push(
      <span key="zoho">
        In Zoho: <span className="text-staff-fg">{hold.zohoValue ?? "Empty"}</span>
      </span>,
    );
  }
  if (hold.laxValue !== undefined) {
    parts.push(
      <span key="lax">
        LAX keeps: <span className="text-staff-fg">{hold.laxValue ?? "Empty"}</span>
      </span>,
    );
  }
  const clearsBy = HOLD_CLEARS_BY[hold.waitsFor];
  if (parts.length === 0 && !clearsBy) return null;
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-staff-xs text-staff-muted">
      {parts}
      {clearsBy ? <span>{clearsBy}</span> : null}
    </span>
  );
}

/**
 * A Zoho record LAX could not apply (a hold): Zoho says one thing, LAX keeps its earlier values
 * until the record is fixed in Zoho or LAX's own state changes. Unlike `ConflictCard` there is no
 * decision to make in LAX, so there is no accept or keep button: one row per open reason (tagged
 * with the Zoho field), when the hold opened, and one "Open in Zoho" button. Renders nothing when
 * no hold is open.
 */
export function HoldCard({
  holds,
  zoho,
  className,
}: {
  holds: readonly HoldReason[];
  /** Where "Open in Zoho" goes, or its loading, missing or unbuildable state. */
  zoho: OpenInZohoState;
  className?: string;
}) {
  if (holds.length === 0) return null;
  const oldest = holds.reduce(
    (first, hold) => (hold.openedAt < first ? hold.openedAt : first),
    holds[0]?.openedAt ?? "",
  );
  const count = holds.length;
  return (
    <Notice
      tone="warning"
      title={HOLD_CARD_TITLE}
      actions={<OpenInZohoButton state={zoho} size="sm" />}
      {...(className ? { className } : {})}
    >
      <div className="flex flex-col gap-3">
        <p>
          Zoho has {count === 1 ? "a change" : `${count} changes`} LAX can't apply. Change{" "}
          {count === 1 ? "it" : "them"} in Zoho and the hold clears by itself. Held since{" "}
          <RelativeTime value={oldest} />.
        </p>
        <IssueList
          title={count === 1 ? "1 reason" : `${count} reasons`}
          allClear={null}
          Link={PlainLink}
          items={holds.map((hold) => ({
            id: hold.id,
            label: hold.message,
            tone: "warning" as const,
            tag: hold.field,
            detail: <Values hold={hold} />,
          }))}
        />
      </div>
    </Notice>
  );
}
