"use client";

import type * as React from "react";
import { Permitted, type StaffPermission } from "../access/staff-access.js";
import { StaffDate } from "../data/cells.js";
import { StaffButton } from "../primitives/button.js";
import { Section } from "./states.js";

export type ConflictDecision = "kept_lax" | "accepted_zoho";

export const KEEP_LAX_LABEL = "Keep LAX value";
export const ACCEPT_ZOHO_LABEL = "Accept Zoho value";

function Side({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-staff-md border border-staff-line-subtle bg-staff-sunken px-3 py-2.5">
      <p className="text-staff-xs font-medium text-staff-muted">{label}</p>
      {value ? (
        <p className="break-words text-staff-md font-medium text-staff-fg">{value}</p>
      ) : (
        <p className="text-staff-md text-staff-muted">Empty</p>
      )}
    </div>
  );
}

/**
 * A conflict waiting for a decision: Zoho's value and LAX's side by side, and the ways to settle
 * it. LAX keeps its own value until someone decides. "Accept Zoho value" is offered only where Zoho's
 * value may replace LAX's (a legacy stock code from before the switch); otherwise a line says why
 * LAX's stays. The buttons are for people who may decide; everyone else sees both values and who
 * can. A hold, where nothing is decided in LAX, is a `HoldCard` instead.
 *
 * The card only reports the choice (`onChoose`); the app confirms it and calls its own API, and
 * passes its dialog as `children`.
 */
export function ConflictCard({
  fieldLabel,
  zohoValue,
  laxValue,
  zohoModifiedAt,
  canAcceptZoho,
  setInLaxLine,
  requires,
  whoCanDecide = "Administrators and catalogue editors can decide this.",
  onChoose,
  children,
}: {
  /** The field in conflict, as staff call it: "Stock code". */
  fieldLabel: string;
  /** Both values, already formatted for reading; null is shown as "Empty". */
  zohoValue: string | null;
  laxValue: string | null;
  /** When Zoho changed it (ISO). */
  zohoModifiedAt: string;
  canAcceptZoho: boolean;
  /** Why LAX's value stays, when Zoho's cannot be accepted. */
  setInLaxLine?: string;
  /** What deciding needs; people without it see `whoCanDecide` instead of the buttons. */
  requires: StaffPermission;
  whoCanDecide?: string;
  onChoose: (decision: ConflictDecision) => void;
  /** The app's confirmation dialog. */
  children?: React.ReactNode;
}) {
  return (
    <Section
      title={`Needs a decision: ${fieldLabel.toLowerCase()}`}
      description={
        <>
          Zoho changed this on <StaffDate value={zohoModifiedAt} />. LAX keeps its own value until
          someone decides.
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Side label="In Zoho" value={zohoValue} />
          <Side label="In LAX" value={laxValue} />
        </div>
        {canAcceptZoho || !setInLaxLine ? null : (
          <p className="text-staff-sm text-staff-muted">{setInLaxLine}</p>
        )}
        <Permitted
          requires={requires}
          fallback={<p className="text-staff-sm text-staff-muted">{whoCanDecide}</p>}
        >
          <div className="flex flex-wrap gap-2">
            <StaffButton variant="secondary" onClick={() => onChoose("kept_lax")}>
              {KEEP_LAX_LABEL}
            </StaffButton>
            {canAcceptZoho ? (
              <StaffButton variant="secondary" onClick={() => onChoose("accepted_zoho")}>
                {ACCEPT_ZOHO_LABEL}
              </StaffButton>
            ) : null}
          </div>
        </Permitted>
      </div>
      {children}
    </Section>
  );
}
