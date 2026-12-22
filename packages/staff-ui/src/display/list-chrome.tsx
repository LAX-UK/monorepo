import type { LinkComponent } from "@auction/ui/lax";
import { ChevronRight } from "lucide-react";
import type * as React from "react";

/** A closing line under the list: how many there are in all, and where to see them. */
export type AttentionFooter = {
  /** What the list leaves out, in words: "All 50 in Works". */
  summary: string;
  /** The action's name: "Open Works". */
  actionLabel: string;
  href: string;
};

/** The closing line under a list: how many there are in all, and where to see them. */
export function ListFooter({ footer, Link }: { footer: AttentionFooter; Link: LinkComponent }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 border-t border-staff-line-subtle px-4 py-2 text-staff-sm">
      <span className="min-w-0 text-staff-muted">{footer.summary}</span>
      <Link
        href={footer.href}
        className="staff-focus -mx-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-staff-xs px-2 font-medium text-staff-fg hover:underline"
      >
        {footer.actionLabel}
        <ChevronRight aria-hidden className="size-4 text-staff-subtle" />
      </Link>
    </div>
  );
}

/** The card header every state shares: the title and, under it, whose queues these are. */
export function ListHeader({
  title,
  description,
}: {
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="border-b border-staff-line-subtle px-4 py-3">
      <h2 className="font-staff text-staff-md font-semibold text-staff-fg">{title}</h2>
      {description ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-staff-xs text-staff-muted">
          {description}
        </p>
      ) : null}
    </div>
  );
}
