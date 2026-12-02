import type { SourceNoticeVm } from "@/server/domain/portfolio-composition";
import { ButtonLink, Notice } from "@auction/ui/lax";
import { withProductNames } from "./product-name";

/**
 * Says which products could not answer in full, so the figures below are never read as complete.
 * When a product did not answer at all, `retryHref` offers to load the page again.
 */
export function PortfolioNotices({
  notices,
  retryHref,
}: {
  notices: SourceNoticeVm[];
  retryHref?: string;
}) {
  if (notices.length === 0) return null;
  const canRetry = retryHref !== undefined && notices.some((n) => n.id.startsWith("unavailable"));
  return (
    <div className="flex flex-col gap-2">
      {notices.map((notice) => (
        <Notice key={notice.id} tone="warning" title={withProductNames(notice.text)} />
      ))}
      {canRetry ? (
        <ButtonLink href={retryHref} variant="secondary" className="self-start">
          Try again
        </ButtonLink>
      ) : null}
    </div>
  );
}
