"use client";

import {
  CATALOGUE_MODULE_LABEL,
  CATALOGUE_RUN_STATUS_LABEL,
  CATALOGUE_RUN_STATUS_TONE,
  catalogueFigures,
  catalogueReasonLabel,
  catalogueRunNotices,
} from "@/server/domain/zoho-catalogue-check.vm";
import type { AdminCatalogueCheckRun, AdminRegisterLastCheck } from "@auction/shop-contracts";
import { EmptyState, Notice, StatGrid, StatusBadge, formatStaffDateTime } from "@auction/staff-ui";

function CatalogueRun({ title, run }: { title: string; run: AdminCatalogueCheckRun }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="font-staff text-staff-sm font-semibold text-staff-fg">{title}</h3>
        <p className="text-staff-sm text-staff-muted">
          {run.finishedAt
            ? `Checked ${formatStaffDateTime(run.finishedAt)}`
            : `Started ${formatStaffDateTime(run.startedAt)}`}
        </p>
        <StatusBadge tone={CATALOGUE_RUN_STATUS_TONE[run.status]}>
          {CATALOGUE_RUN_STATUS_LABEL[run.status]}
        </StatusBadge>
      </div>
      {catalogueRunNotices(run, formatStaffDateTime).map((notice) => (
        <Notice key={notice.id} tone={notice.tone} title={notice.title}>
          {notice.detail}
        </Notice>
      ))}
      <StatGrid label={title} items={catalogueFigures(run)} />
      {run.reasons.length > 0 ? (
        <ul className="divide-y divide-staff-line-subtle rounded-staff-md border border-staff-line-subtle">
          {run.reasons.map((row) => (
            <li
              key={`${row.module}-${row.outcome}-${row.reason}`}
              className="flex items-center justify-between gap-4 px-3 py-2 text-staff-sm"
            >
              <span className="min-w-0 text-staff-fg">
                {CATALOGUE_MODULE_LABEL[row.module]} ·{" "}
                {row.outcome === "hold" ? "would be held: " : "left out: "}
                {catalogueReasonLabel(row.reason)}
              </span>
              <span className="shrink-0 tabular-nums text-staff-muted">{row.count}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {run.wouldIssue.length > 0 ? (
        <div className="flex min-w-0 flex-col gap-2">
          <h4 className="font-staff text-staff-sm font-semibold text-staff-fg">
            Codes LAX would issue
          </h4>
          <ul className="divide-y divide-staff-line-subtle rounded-staff-md border border-staff-line-subtle">
            {run.wouldIssue.map((row) => (
              <li
                key={`${row.module}-${row.zohoRecordId}`}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-staff-sm"
              >
                <span className="min-w-0 break-all font-mono text-staff-fg">{row.code}</span>
                <span className="min-w-0 text-staff-muted">
                  {CATALOGUE_MODULE_LABEL[row.module]}
                  {row.title ? ` · ${row.title}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The Zoho catalogue-master check (originals and print runs). It runs as a dry run until the
 * switch: it reports what LAX would add, update, hold or leave out, and the codes it would issue,
 * and applies nothing. Not drawn where the API does not report it.
 */
export function CatalogueCheckSection({
  catalogue,
}: {
  catalogue: AdminRegisterLastCheck["catalogue"];
}) {
  if (!catalogue) return null;
  const { incremental, nightly } = catalogue;
  return (
    <section
      aria-labelledby="catalogue-check-title"
      className="flex flex-col gap-4 border-t border-staff-line-subtle p-4"
    >
      <div className="flex flex-col gap-1">
        <h2
          id="catalogue-check-title"
          className="font-staff text-staff-md font-semibold text-staff-fg"
        >
          Print runs and originals from Zoho
        </h2>
        <p className="max-w-prose text-staff-sm text-staff-muted">
          A dry run of Zoho as the catalogue master: what LAX would add, update or hold, and the
          codes it would issue. Nothing is applied in LAX or written to Zoho.
        </p>
      </div>
      {incremental || nightly ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {incremental ? <CatalogueRun title="Last 15-minute check" run={incremental} /> : null}
          {nightly ? <CatalogueRun title="Last nightly check" run={nightly} /> : null}
        </div>
      ) : (
        <EmptyState
          size="compact"
          title="No catalogue check has run yet"
          description="The first nightly check reads every original and print run in Zoho. Its result appears here after it."
        />
      )}
    </section>
  );
}
