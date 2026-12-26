"use client";

import { formatAdminRelativeTimeLabel } from "@/lib/admin/format-admin-relative-time";
import { Notice, StaffButton } from "@auction/staff-ui";

/** "2m ago" and "Just now" read as they are; an older record is given its date. */
function whenPhrase(label: string): string {
  return label === "Just now" || label.endsWith(" ago") ? label : `on ${label}`;
}

/**
 * A form that was saved over someone else's change: said where the person is working, with a
 * Reload that brings in the current record. The save was refused, nothing was overwritten. The
 * The API does not say who made the change (it can be another tab or a system write), so the copy
 * stays neutral.
 */
export function StaleEditNotice({
  record,
  currentUpdatedAt,
  onReload,
  now,
}: {
  /** What was being edited, lower case: "lot", "sale". */
  record: string;
  /** When the record last changed, as the API reported it with the refusal. */
  currentUpdatedAt?: string | undefined;
  onReload: () => void;
  /** For tests, so the age reads the same every time. */
  now?: Date;
}) {
  const label = formatAdminRelativeTimeLabel(currentUpdatedAt, now);
  return (
    <Notice
      tone="warning"
      alert
      title={`This ${record} was updated`}
      actions={
        <StaffButton size="sm" variant="secondary" onClick={onReload}>
          Reload
        </StaffButton>
      }
    >
      {label
        ? `This ${record} was saved ${whenPhrase(label)} since you opened it, so your save was not applied.`
        : `This ${record} was saved since you opened it, so your save was not applied.`}{" "}
      Reload to see the changes; fields you edited keep what you typed.
    </Notice>
  );
}
