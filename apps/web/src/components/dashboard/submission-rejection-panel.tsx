import type { ItemSubmission } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import Link from "next/link";

type Props = {
  submission: Pick<ItemSubmission, "status" | "rejectionReason" | "reviewNotes" | "id">;
};

export function SubmissionRejectionPanel({ submission }: Props) {
  if (submission.status !== "rejected") return null;

  return (
    <Notice
      tone="danger"
      titleAs="h3"
      title="Work not accepted"
      actions={
        <ButtonLink
          variant="primary"
          Link={Link}
          href={`/selling/new?fromRejected=${encodeURIComponent(submission.id)}`}
        >
          Resubmit with updates
        </ButtonLink>
      }
    >
      <div className="space-y-2">
        {submission.rejectionReason ? (
          <p>
            <span className="font-semibold">Reason: </span>
            {submission.rejectionReason}
          </p>
        ) : null}
        {submission.reviewNotes ? <p>{submission.reviewNotes}</p> : null}
        <p>You can submit a new item with updated information. Our team will review it again.</p>
      </div>
    </Notice>
  );
}
