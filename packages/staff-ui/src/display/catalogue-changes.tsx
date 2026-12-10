"use client";

import { Notice } from "@auction/ui/lax";
import { RefreshCw } from "lucide-react";
import * as React from "react";
import { StaffButton } from "../primitives/button.js";
import { type ChangesRow, ChangesTable } from "./changes-table.js";
import { joinLabels } from "./zoho-kit-copy.js";

/** One copy of a Zoho record (a lax art listing, a Bid lot, a prints listing) that differs. */
export type CatalogueChange = {
  /** Which copy, unique on the record: "lax_art", "bid_lot". */
  key: string;
  /** The copy as staff call it: "lax art listing". */
  name: string;
  /** The heading of the copy's column: "lax art now". */
  nowHeading: string;
  /** A draft takes Zoho's values on "Update from Zoho"; anything else keeps its own until staff decide. */
  draft: boolean;
  /** Whether this copy can be updated from Zoho at all (a draft, nothing locking it). */
  canUpdate: boolean;
  /** Every field, the copy's value beside Zoho's; rows that differ are marked `changes`. */
  rows: readonly ChangesRow[];
  /** Why the copy is not changed automatically, when it is not. */
  note?: string | null;
};

export type CatalogueChangeViewProps = {
  change: CatalogueChange;
  /** Whether this person may update; they still see the difference without it. */
  permitted: boolean;
  saving: boolean;
  /** Why the last attempt failed; the difference stays on screen so staff can try again. */
  formError: string | null;
  onUpdate: () => void;
};

/**
 * One copy that no longer matches Zoho: the fields that differ, the copy's value beside Zoho's,
 * then either "Update from Zoho" (a draft) or why staff decide (published, in a live or upcoming
 * sale). It renders from props, so every state can be drawn on its own.
 */
export function CatalogueChangeView({
  change,
  permitted,
  saving,
  formError,
  onUpdate,
}: CatalogueChangeViewProps) {
  const changed = change.rows.filter((row) => row.changes).map((row) => row.label);
  return (
    <Notice
      tone="warning"
      title={`Zoho changed since it was listed: ${change.name}`}
      actions={
        change.canUpdate && permitted ? (
          <StaffButton
            variant="secondary"
            size="sm"
            icon={<RefreshCw aria-hidden />}
            loading={saving}
            onClick={onUpdate}
          >
            {formError ? "Try again" : "Update from Zoho"}
          </StaffButton>
        ) : null
      }
    >
      <div className="flex flex-col gap-3">
        <p>
          Zoho has a different {joinLabels(changed)}. The{" "}
          {change.draft
            ? `${change.name} is a draft, so it can take Zoho's values.`
            : `${change.name} keeps what it had until staff decide.`}
        </p>
        <ChangesTable
          label={`What differs on the ${change.name}`}
          beforeHeading={change.nowHeading}
          afterHeading="Zoho now"
          rows={change.rows}
        />
        {change.note ? <p className="text-staff-xs text-staff-muted">{change.note}</p> : null}
        {formError ? <Notice tone="danger" alert title={formError} /> : null}
      </div>
    </Notice>
  );
}

/**
 * The copies of one Zoho record that differ from Zoho (the record's "Catalogue changes"). Renders
 * nothing when they all match. `onUpdate` takes one copy's values from Zoho and answers with the
 * error to show, or null when it worked; the app shows its own success toast and refreshes.
 */
/** Shown when an update did not answer at all (it threw), rather than returning a reason. */
export const UPDATE_FAILED_MESSAGE = "The update did not finish. Nothing was changed. Try again.";

export function CatalogueChanges({
  changes,
  permitted,
  onUpdate,
}: {
  changes: readonly CatalogueChange[];
  permitted: boolean;
  onUpdate: (key: string) => Promise<string | null>;
}) {
  const [saving, setSaving] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Partial<Record<string, string>>>({});
  if (changes.length === 0) return null;

  async function update(key: string) {
    setSaving(key);
    setErrors((current) => ({ ...current, [key]: undefined }));
    let error: string | null;
    try {
      error = await onUpdate(key);
    } catch {
      // A rejected update must not spin for ever: say so beside the difference, keep it on screen.
      error = UPDATE_FAILED_MESSAGE;
    } finally {
      setSaving(null);
    }
    if (error) setErrors((current) => ({ ...current, [key]: error }));
  }

  return (
    <div className="flex flex-col gap-3">
      {changes.map((change) => (
        <CatalogueChangeView
          key={change.key}
          change={change}
          permitted={permitted}
          saving={saving === change.key}
          formError={errors[change.key] ?? null}
          onUpdate={() => void update(change.key)}
        />
      ))}
    </div>
  );
}
