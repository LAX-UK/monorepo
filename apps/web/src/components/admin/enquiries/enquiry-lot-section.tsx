"use client";

import type { EnquiryLot } from "@/lib/data/http/admin-enquiries.schema";
import {
  RecordThumbnail,
  Section,
  StaffButton,
  type StaffLinkComponent,
  TextLink,
  formatStaffDate,
  formatStaffMoneyRange,
} from "@auction/staff-ui";
import { ExternalLink } from "@auction/staff-ui/icons";
import { lotPath } from "@auction/types";
import Link from "next/link";

const NextLink: StaffLinkComponent = Link;

/** "Lot 12 · Title", or the title alone when the lot has no number. */
export function lotHeading(lot: Pick<EnquiryLot, "lotNumber" | "title">): string {
  return lot.lotNumber === null ? lot.title : `Lot ${lot.lotNumber} · ${lot.title}`;
}

/** The one live line: where the lot stands now, apart from the snapshot above it. */
export function lotNowText(now: EnquiryLot["now"]): string {
  switch (now.kind) {
    case "not_sold":
      return "Not sold";
    case "sold":
      return now.on ? `Sold on ${formatStaffDate(now.on)}` : "Sold";
    case "withdrawn":
      return "Withdrawn";
    case "offered_again":
      return "Offered again";
    case "deleted":
      return "Lot deleted";
  }
}

/**
 * The lot the client asked about, shown as it was when they sent it (LE10). Only the Now line
 * is live. A deleted lot keeps its snapshot and loses its links.
 */
export function LotSection({ lot }: { lot: EnquiryLot }) {
  const heading = lotHeading(lot);
  const lotLive = lot.lotId !== null && lot.now.kind !== "deleted";
  const estimate =
    lot.estimateLowMinor !== null && lot.estimateHighMinor !== null
      ? formatStaffMoneyRange(
          lot.estimateLowMinor,
          lot.estimateHighMinor,
          lot.estimateCurrency ?? "GBP",
        )
      : null;
  return (
    <Section
      id="lot"
      title="Lot"
      action={
        lotLive && lot.lotId ? (
          <StaffButton asChild size="sm" variant="ghost">
            <a href={lotPath({ id: lot.lotId, title: lot.title })}>
              <ExternalLink aria-hidden className="size-4" />
              View on lax bid
            </a>
          </StaffButton>
        ) : null
      }
    >
      <div className="flex items-start gap-4">
        <RecordThumbnail src={lot.picturePath} title={heading} className="size-16" />
        <div className="flex min-w-0 flex-col gap-1 text-staff-sm text-staff-fg">
          <p className="m-0 break-words font-medium">
            {lotLive && lot.lotId ? (
              <TextLink Link={NextLink} href={`/admin/lots/${lot.lotId}`}>
                {heading}
              </TextLink>
            ) : (
              heading
            )}
          </p>
          <p className="m-0 break-words text-staff-muted">
            {lot.artistName ? `${lot.artistName} · ` : ""}
            <TextLink Link={NextLink} href={`/admin/sales/${lot.saleId}`}>
              {lot.saleTitle}
            </TextLink>
          </p>
          {estimate ? (
            <p className="m-0 text-staff-muted">
              Estimate <span className="tabular-nums">{estimate}</span>
            </p>
          ) : null}
          <p className="m-0">
            <span className="text-staff-muted">Now:</span> {lotNowText(lot.now)}
          </p>
        </div>
      </div>
    </Section>
  );
}
