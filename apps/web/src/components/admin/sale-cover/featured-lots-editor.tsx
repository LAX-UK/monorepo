"use client";

import { moveEntry, removeStaleFeatured } from "@/lib/admin/sale-cover/cover-draft";
import {
  type CoverLotOption,
  type CoverSaleVisibility,
  lotLabel,
} from "@/lib/admin/sale-cover/cover-view";
import {
  type FeaturedLotIssue,
  featuredIssueLine,
  featuredLotIssues,
  featuredSaleLineParts,
} from "@/lib/admin/sale-cover/featured-lot-issues";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import {
  EnumSelect,
  Notice,
  Section,
  SortableList,
  StaffButton,
  StaffPicture,
} from "@auction/staff-ui";
import { FEATURED_LOTS_FULL, SALE_FEATURED_LOTS_MAX, type SaleStatus } from "@auction/types";
import { useMemo } from "react";

type Props = {
  lots: readonly CoverLotOption[];
  featuredLotIds: readonly string[];
  /** The lot the default cover is a detail of, if any. */
  coverLotId: string | null;
  canEdit: boolean;
  saleId: string;
  /** The sale's status and visibility facts, which the home page's rules read. */
  saleStatus: SaleStatus;
  saleVisibility: CoverSaleVisibility;
  onChange: (lotIds: string[]) => void;
};

const REMOVE_STALE = "Remove lots no longer in this sale";

type Row = { id: string; lot: CoverLotOption | null; issues: FeaturedLotIssue[] };

/**
 * The lots the home page leads with, in order: the hero's plate and the hang read this list.
 * Reorder by dragging the handle or with the keyboard; add from the lots in this sale.
 */
export function FeaturedLotsEditor({
  lots,
  featuredLotIds,
  coverLotId,
  canEdit,
  saleId,
  saleStatus,
  saleVisibility,
  onChange,
}: Props) {
  const byId = useMemo(() => new Map(lots.map((lot) => [lot.id, lot])), [lots]);
  const report = useMemo(
    () =>
      featuredLotIssues(
        { ...saleVisibility, status: saleStatus },
        lots.map((lot) => ({ id: lot.id, saleId, status: lot.status, images: lot.images })),
        featuredLotIds,
      ),
    [saleId, saleStatus, saleVisibility, lots, featuredLotIds],
  );
  const rows = useMemo<Row[]>(
    () =>
      featuredLotIds.map((id, index) => ({
        id,
        lot: byId.get(id) ?? null,
        issues: report.lots[index]?.issues ?? [],
      })),
    [featuredLotIds, byId, report],
  );
  const hasStale = rows.some((row) => row.lot === null);
  const addable = lots.filter((lot) => !featuredLotIds.includes(lot.id));
  const full = featuredLotIds.length >= SALE_FEATURED_LOTS_MAX;
  const saleLine = report.saleLine ? featuredSaleLineParts(report.saleLine) : null;
  const removeStale = () => onChange(removeStaleFeatured(featuredLotIds, new Set(byId.keys())));
  const firstStaleId = rows.find((row) => row.lot === null)?.id;

  return (
    <Section
      title="Featured lots"
      description="Order used by the hero's plate and the hang."
      action={
        <span className="text-staff-sm text-staff-muted tabular-nums">
          {featuredLotIds.length} of {SALE_FEATURED_LOTS_MAX}
        </span>
      }
    >
      <div className="flex flex-col gap-4">
        {saleLine ? (
          <Notice tone="info" title={saleLine.title}>
            {saleLine.detail}
          </Notice>
        ) : null}
        {canEdit && hasStale ? (
          // Full width under the Notice on a phone; at sm and up the button sits in the stale row.
          <StaffButton edits variant="ghost" className="w-full sm:hidden" onClick={removeStale}>
            {REMOVE_STALE}
          </StaffButton>
        ) : null}
        {rows.length === 0 ? null : (
          <SortableList
            label="Featured lots"
            items={rows}
            getKey={(row) => row.id}
            itemName={(row) => (row.lot ? lotLabel(row.lot) : "A lot no longer in this sale")}
            {...(canEdit
              ? {
                  onMove: (from: number, to: number) =>
                    onChange(moveEntry(featuredLotIds, from, to)),
                  onRemove: (index: number) =>
                    onChange(featuredLotIds.filter((_, i) => i !== index)),
                }
              : {})}
            invalid={(row) => row.lot === null}
            renderItem={(row) => (
              <FeaturedLotRow
                row={row}
                isCover={row.id === coverLotId}
                onRemoveStale={canEdit && row.id === firstStaleId ? removeStale : undefined}
              />
            )}
          />
        )}
        {canEdit && addable.length > 0 ? (
          <div className="max-w-[420px]">
            <EnumSelect
              aria-label="Add a lot"
              value={null}
              placeholder={full ? FEATURED_LOTS_FULL : "Add a lot"}
              disabled={full}
              onValueChange={(lotId) => onChange([...featuredLotIds, lotId])}
              options={addable.map((lot) => ({ value: lot.id, label: lotLabel(lot) }))}
            />
          </div>
        ) : null}
        {canEdit && addable.length === 0 && lots.length > 0 ? (
          <p className="text-staff-sm text-staff-muted">Every lot in this sale is featured.</p>
        ) : null}
      </div>
    </Section>
  );
}

function FeaturedLotRow({
  row,
  isCover,
  onRemoveStale,
}: {
  row: Row;
  isCover: boolean;
  onRemoveStale: (() => void) | undefined;
}) {
  if (!row.lot) {
    return (
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="text-staff-sm font-medium text-staff-danger-fg">
            This lot is no longer in the sale
          </span>
          <span className="text-staff-xs text-staff-muted">
            Remove it so the list can be saved.
          </span>
        </span>
        {onRemoveStale ? (
          <StaffButton
            edits
            variant="ghost"
            size="sm"
            className="hidden shrink-0 sm:inline-flex"
            onClick={onRemoveStale}
          >
            {REMOVE_STALE}
          </StaffButton>
        ) : null}
      </div>
    );
  }
  const photo = row.lot.images[0];
  const facts = [
    isCover ? "Cover lot" : null,
    row.lot.dimensions ? `size ${row.lot.dimensions}` : null,
  ]
    .filter((fact): fact is string => fact !== null)
    .join(" · ");
  const issueLines = row.issues.map(featuredIssueLine);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <StaffPicture
        src={photo ? resolveMediaSrc(photo) : null}
        // alt: decorative thumbnail; the lot's title is printed beside it
        alt=""
        decorative
        className="size-10 shrink-0 rounded-staff-xs bg-staff-sunken"
        imgClassName="object-cover"
      />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-staff-sm font-medium text-staff-fg">
          {lotLabel(row.lot)}
        </span>
        {issueLines.length > 0 ? (
          <span className="text-staff-xs text-staff-warning-fg">{issueLines.join(" ")}</span>
        ) : (
          <span className="truncate text-staff-xs text-staff-muted">
            {facts || "No size recorded"}
          </span>
        )}
      </span>
    </div>
  );
}
