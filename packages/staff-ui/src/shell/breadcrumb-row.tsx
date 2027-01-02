import type * as React from "react";

/**
 * A record header's first line: breadcrumbs, with the record pager at the far end. It holds one
 * control's height whether or not there is a pager, so the title does not move between records.
 */
export function BreadcrumbRow({
  breadcrumbs,
  pager,
}: {
  breadcrumbs?: React.ReactNode;
  pager?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-control-sm w-full items-center justify-between gap-3">
      <div className="min-w-0 flex-1">{breadcrumbs}</div>
      {pager ? <div className="shrink-0">{pager}</div> : null}
    </div>
  );
}
