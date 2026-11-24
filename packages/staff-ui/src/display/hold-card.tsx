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
 * The line under each hold: what clears it. A hold that waits for a Zoho edit is marked as the
 * one to change in Zoho; the others clear by themselves once LAX's own state changes.
 */
export const HOLD_CLEARS_BY: Record<HoldWaitsFor, string> = {
  zoho_edit: "Change this in Zoho.",
  basket_closed: "Clears by itself when the basket closes.",
  original_in_register: "Clears by itself when the original arrives from Zoho.",
  reservation_done: "Clears by itself when the reservation is completed or released.",
};

export const HOLD_CARD_TITLE = "Held: LAX is still using its earlier values";

/**
 * The card's first sentence, from what the holds wait for. Staff are only sent to Zoho for the
 * holds a Zoho edit clears; a hold waiting on LAX says there is nothing to do in Zoho.
 */
export function holdCardIntro(holds: readonly Pick<HoldReason, "waitsFor">[]): string {
  const inZoho = holds.filter((hold) => hold.waitsFor === "zoho_edit").length;
  if (inZoho === holds.length) {
    return inZoho === 1
      ? "Zoho has a change LAX can't apply. Change it in Zoho and the hold clears by itself."
      : `Zoho has ${inZoho} changes LAX can't apply. Change them in Zoho and the hold clears by itself.`;
  }
  if (inZoho === 0) return "LAX is waiting for its own state to change; nothing to do in Zoho.";
  return "Change the Zoho values marked below; the rest clear by themselves.";
}

/** The earliest of these ISO times, compared as instants (any offset), or null with none. */
export function oldestOpenedAt(holds: readonly Pick<HoldReason, "openedAt">[]): string | null {
  let oldest: { at: string; ms: number } | null = null;
  for (const hold of holds) {
    const ms = new Date(hold.openedAt).getTime();
    if (Number.isNaN(ms)) continue;
    if (!oldest || ms < oldest.ms) oldest = { at: hold.openedAt, ms };
  }
  return oldest?.at ?? null;
}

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
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-staff-xs text-staff-muted">
      {parts}
      <span>{HOLD_CLEARS_BY[hold.waitsFor]}</span>
      <span>
        Opened <RelativeTime value={hold.openedAt} />
      </span>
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
  const oldest = oldestOpenedAt(holds);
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
          {holdCardIntro(holds)}
          {oldest ? (
            <>
              {" "}
              Held since <RelativeTime value={oldest} />.
            </>
          ) : null}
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
