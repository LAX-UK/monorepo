"use client";

import { Notice, StaffButton } from "@auction/staff-ui";

/** A change that did not go through, as the dialog or section shows it. */
export type EnquiryWriteFailure = { message: string; stale: boolean };

/**
 * A change that did not go through, shown where it was made. A stale edit offers a reload and
 * keeps what was typed; any other failure says nothing was changed and offers another try.
 */
export function EnquiryWriteFailureNotice({
  failure,
  title,
  onReload,
  typed = true,
}: {
  failure: EnquiryWriteFailure;
  /** What failed, in the past tense: "The enquiry couldn't be closed". */
  title: string;
  onReload: () => void;
  /** False where nothing was typed (a status change), so the notice does not mention a box. */
  typed?: boolean;
}) {
  return failure.stale ? (
    <Notice
      tone="warning"
      alert
      title="This enquiry changed"
      actions={
        <StaffButton size="sm" variant="secondary" onClick={onReload}>
          Reload
        </StaffButton>
      }
    >
      Someone else changed this enquiry while you had it open.{" "}
      {typed
        ? "Reload to see their changes; what you typed stays in the box."
        : "Reload to see their changes, then try again."}
    </Notice>
  ) : (
    <Notice tone="danger" alert title={title}>
      {failure.message}
    </Notice>
  );
}
