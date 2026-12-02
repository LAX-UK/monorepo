import { changesRequestedCopy } from "@/lib/seller/consignment-changes-copy";
import { formatDate } from "@/lib/ui/format";
import type { ItemSubmission } from "@auction/types";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import { MessageSquareText } from "lucide-react";
import Link from "next/link";

type Props = {
  submission: Pick<ItemSubmission, "status" | "changesRequestedNote" | "changesRequestedAt">;
  /** The member who sent the work, named to people who cannot make the changes themselves. */
  sentBy: string | null;
  /** Where "Make changes" leads; `null` for a member whose role may only read. */
  editHref: string | null;
};

/**
 * "Needs changes": the specialist's request, word for word, and the one way to answer it. The
 * consignment stays a record; "Make changes" opens the form on its own page. Members who can
 * only read are told who is making the changes.
 */
export function SubmissionChangesRequestedPanel({ submission, sentBy, editHref }: Props) {
  if (submission.status !== "changes_requested") return null;
  const { lead } = changesRequestedCopy({ canEdit: editHref !== null, sentBy });
  return (
    <section data-testid="changes-requested">
      <Notice
        tone="warning"
        titleAs="h2"
        title="Your specialist asked for changes"
        actions={
          editHref ? (
            <ButtonLink href={editHref} Link={Link} variant="primary" className="w-full sm:w-auto">
              Make changes
            </ButtonLink>
          ) : undefined
        }
      >
        <div className="space-y-3">
          <p>{lead}</p>
          {submission.changesRequestedNote ? (
            <figure className="flex gap-3 rounded-lax-menu bg-lax-surface p-3 text-lax-fg">
              <MessageSquareText className="mt-0.5 size-4 shrink-0 text-lax-muted" aria-hidden />
              <div className="min-w-0 space-y-1">
                <blockquote className="whitespace-pre-line">
                  {submission.changesRequestedNote}
                </blockquote>
                <figcaption className="text-lax-12 text-lax-muted">
                  Specialist
                  {submission.changesRequestedAt
                    ? ` · ${formatDate(submission.changesRequestedAt)}`
                    : ""}
                </figcaption>
              </div>
            </figure>
          ) : null}
        </div>
      </Notice>
    </section>
  );
}
