"use client";

import { CatalogueChanges } from "@/components/from-zoho/catalogue-changes.client";
import { ConflictCard } from "@/components/from-zoho/conflict-card.client";
import { GallerySaleNotice } from "@/components/from-zoho/reopen-gallery-sale.client";
import {
  useCanOfferAtAuction,
  useOfferAtAuction,
} from "@/components/from-zoho/use-offer-at-auction.client";
import {
  useCanOfferOnLaxArt,
  useOfferOnLaxArt,
} from "@/components/from-zoho/use-offer-on-lax-art.client";
import { ZohoCatalogueValue } from "@/components/from-zoho/zoho-catalogue-value";
import { ZohoPriceValue } from "@/components/from-zoho/zoho-price-value";
import { ZohoMirrorBadge } from "@/components/zoho/zoho-mirror-badge";
import { bidLotUrl } from "@/lib/offer-at-auction-links";
import { whereItIsLine } from "@/server/domain/where-it-is.vm";
import type { ZohoMirrorBadgeView } from "@/server/domain/zoho-mirror.vm";
import {
  CONFLICT_FIELD_LABEL,
  RESOLUTION_LABEL,
  ZOHO_QUEUE_PATH,
  auctionOfferAvailability,
  buildRegisterTimeline,
  kindLabel,
  laxArtOfferAvailability,
  missingSummary,
  presentConflictValue,
} from "@/server/domain/zoho-register.vm";
import type { AdminRegisterDetail } from "@auction/shop-contracts";
import {
  DetailPage,
  KeyValueList,
  MetaItem,
  Notice,
  type OverflowAction,
  OverflowMenu,
  Section,
  StaffBreadcrumbs,
  StaffButton,
  StaffDate,
  type StaffLinkComponent,
  Timeline,
  WhereItIsChip,
  WhereItIsSection,
  toast,
} from "@auction/staff-ui";
import { Copy, ExternalLink, Gavel, Globe, MoveRight } from "@auction/staff-ui/icons";
import Link from "next/link";
import type { ReactNode } from "react";

const NextLink: StaffLinkComponent = Link;

const imagesLine = (count: number) =>
  count === 0 ? "None yet" : `${count} ${count === 1 ? "image" : "images"}`;

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error(`Could not copy the ${what.toLowerCase()}`);
  }
}

/**
 * One artwork that came in from Zoho. Where it is comes first, because it is what staff come to
 * act on: they offer the artwork on lax.art from here, which makes a draft and opens it. The
 * catalogue details are read-only, because Zoho owns them: "Edit in Zoho" opens the Product.
 * Conflicts sit before everything else, since they are the one thing that needs a person; decided
 * ones stay below, and the rail holds the history.
 */
export function FromZohoRecord({
  detail,
  zohoUrl,
  bidAdminUrl = null,
  locationPanel = null,
  consignorPanel = null,
  zohoMirror = null,
}: {
  detail: AdminRegisterDetail;
  /** The Product's page in Zoho; null when no CRM address is set. */
  zohoUrl: string | null;
  /** Where Bid admin lives, for a person who can open it; null for everyone else. */
  bidAdminUrl?: string | null;
  /** Where the artwork physically is and has been, streamed in by the page. */
  locationPanel?: ReactNode;
  /** Who consigned the original and on what agreement, streamed in by the page. */
  consignorPanel?: ReactNode;
  /** The "Mirrored to Zoho" badge (Z1); null when the artwork has nothing to mirror. */
  zohoMirror?: ZohoMirrorBadgeView | null;
}) {
  const open = detail.conflicts.filter((conflict) => conflict.status === "open");
  const decided = detail.conflicts.filter((conflict) => conflict.status === "resolved");
  const missing = missingSummary(detail.missing);
  const timeline = buildRegisterTimeline(detail.events);

  const canOffer = useCanOfferOnLaxArt();
  const offerOnLaxArt = useOfferOnLaxArt({ registerId: detail.registerId, title: detail.title });
  const canOfferAtAuction = useCanOfferAtAuction();
  const offerAtAuction = useOfferAtAuction({
    registerId: detail.registerId,
    title: detail.title,
    links: { bidAdminUrl, zohoUrl },
  });
  const auction = auctionOfferAvailability(detail);
  const lotHref = detail.whereItIs.bidLot
    ? bidLotUrl(bidAdminUrl, detail.whereItIs.bidLot.lotId)
    : null;
  const availability = laxArtOfferAvailability(detail);
  const isPrint = detail.kind !== "original";
  const line = whereItIsLine(detail.whereItIs, {
    isPrint,
    draftCreatedAt: detail.laxArt?.createdAt ?? null,
  });
  // Zoho's own Sold or Reserved: the place says "Not offered", so the notice says why not.
  const heldByZoho =
    availability.kind === "blocked" &&
    (detail.whereItIs.key === "not_offered" || detail.whereItIs.key === "withdrawn");

  const offerButton = (variant: "primary" | "secondary") =>
    availability.kind === "offer" ? (
      <StaffButton variant={variant} icon={<Globe aria-hidden />} onClick={offerOnLaxArt.start}>
        Offer on lax.art…
      </StaffButton>
    ) : availability.kind === "blocked" ? (
      <StaffButton
        variant={variant}
        icon={<Globe aria-hidden />}
        disabledReason={availability.reason}
      >
        Offer on lax.art…
      </StaffButton>
    ) : null;
  const openButton = (variant: "primary" | "secondary") =>
    availability.kind === "open" ? (
      <StaffButton variant={variant} icon={<MoveRight aria-hidden />} asChild>
        <Link href={availability.href}>Open on lax.art</Link>
      </StaffButton>
    ) : null;

  const lotButton = (variant: "primary" | "secondary") =>
    lotHref ? (
      <StaffButton variant={variant} icon={<ExternalLink aria-hidden />} asChild>
        <a href={lotHref} target="_blank" rel="noopener noreferrer">
          Open lot in LAX Bid
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </StaffButton>
    ) : null;
  // A lot in LAX Bid is where staff go next, the way a lax.art listing is.
  const lotIsPrimary = lotHref !== null && availability.kind !== "open";

  const auctionActions: OverflowAction[] =
    canOfferAtAuction && auction.kind !== "hidden"
      ? [
          {
            id: "offer-at-auction",
            label: "Offer at auction…",
            icon: Gavel,
            ...(auction.kind === "blocked"
              ? { disabledReason: auction.reason }
              : { onSelect: offerAtAuction.start }),
          },
        ]
      : [];

  const copyActions: OverflowAction[] = [
    {
      id: "copy-stock-code",
      label: "Copy stock code",
      icon: Copy,
      onSelect: () => void copy(detail.stockCode, "Stock code"),
    },
    {
      id: "copy-zoho-product",
      label: "Copy Zoho product id",
      icon: Copy,
      onSelect: () => void copy(detail.zohoProductId, "Zoho product id"),
    },
  ];

  return (
    <>
      <DetailPage
        breadcrumbs={
          <StaffBreadcrumbs
            Link={NextLink}
            items={[{ label: "From Zoho", href: ZOHO_QUEUE_PATH }, { label: detail.title }]}
          />
        }
        title={detail.title}
        status={
          isPrint && !zohoMirror ? undefined : (
            <>
              {isPrint ? null : <WhereItIsChip chip={detail.whereItIs.chip} />}
              {zohoMirror ? <ZohoMirrorBadge view={zohoMirror} /> : null}
            </>
          )
        }
        meta={
          <>
            <MetaItem label="Stock code">{detail.stockCode}</MetaItem>
            <MetaItem label="Artist">{detail.artistName}</MetaItem>
            <MetaItem label="Zoho last edited">
              <StaffDate value={detail.zohoModifiedAt} />
            </MetaItem>
          </>
        }
        primaryAction={
          lotIsPrimary
            ? lotButton("primary")
            : canOffer
              ? availability.kind === "open"
                ? openButton("primary")
                : offerButton("primary")
              : null
        }
        secondaryActions={
          zohoUrl ? (
            <StaffButton asChild variant="secondary" icon={<ExternalLink aria-hidden />}>
              <a href={zohoUrl} target="_blank" rel="noopener noreferrer">
                Edit in Zoho
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </StaffButton>
          ) : null
        }
        overflow={<OverflowMenu actions={[...auctionActions, ...copyActions]} />}
        editRequires="artwork_register.review"
        resource="this artwork"
        notice={
          missing || heldByZoho || detail.gallerySale ? (
            <div className="flex flex-col gap-3">
              <GallerySaleNotice detail={detail} />
              {heldByZoho && availability.kind === "blocked" ? (
                <Notice tone="warning" title="This artwork can't go on lax.art yet">
                  {availability.reason}
                </Notice>
              ) : null}
              {missing ? (
                <Notice tone="warning" title={missing}>
                  Add what is missing in Zoho. It arrives here by itself.
                </Notice>
              ) : null}
            </div>
          ) : null
        }
        rail={
          <Section title="History">
            <Timeline label="Artwork history" events={timeline} />
          </Section>
        }
        railLabel="History"
      >
        {open.map((conflict) => (
          <ConflictCard key={conflict.conflictId} conflict={conflict} />
        ))}

        <CatalogueChanges registerId={detail.registerId} changes={detail.catalogueChanges} />

        <WhereItIsSection
          chip={detail.whereItIs.chip}
          lead={line.lead}
          {...(line.trail ? { trail: line.trail } : {})}
          {...(line.note ? { note: line.note } : {})}
          actions={
            canOffer || lotHref ? (
              <>
                {canOffer ? offerButton("secondary") : null}
                {canOffer ? openButton("secondary") : null}
                {lotButton("secondary")}
              </>
            ) : undefined
          }
        />

        {locationPanel}

        {consignorPanel}

        <Section title="Catalogue" description="Edited in Zoho and kept up to date here.">
          <KeyValueList
            items={[
              { label: "Title", value: detail.title },
              { label: "Artist", value: `${detail.artistName} (${detail.artistCode})` },
              { label: "Original or print", value: kindLabel(detail.kind) },
              { label: "Stock code", value: detail.stockCode, copyValue: detail.stockCode },
              { label: "Medium", value: <ZohoCatalogueValue value={detail.medium} /> },
              { label: "Size", value: <ZohoCatalogueValue value={detail.dimensions} /> },
              { label: "Year", value: <ZohoCatalogueValue value={detail.year} /> },
              { label: "Images", value: imagesLine(detail.imageCount) },
              {
                label: "Status in Zoho",
                value: <ZohoCatalogueValue value={detail.catalogueStatus} />,
              },
              { label: "Price in Zoho", value: <ZohoPriceValue zohoPrice={detail.zohoPrice} /> },
              {
                label: "Zoho product",
                value: detail.zohoProductId,
                copyValue: detail.zohoProductId,
              },
            ]}
          />
        </Section>

        {decided.length > 0 ? (
          <Section title="Decided" bodyClassName="p-0">
            <ul className="divide-y divide-staff-line-subtle">
              {decided.map((conflict) => (
                <li key={conflict.conflictId} className="flex flex-col gap-0.5 px-4 py-3">
                  <p className="text-staff-sm font-medium text-staff-fg">
                    {CONFLICT_FIELD_LABEL[conflict.field]}:{" "}
                    {conflict.resolution ? RESOLUTION_LABEL[conflict.resolution] : "Decided"}
                  </p>
                  <p className="text-staff-xs text-staff-muted">
                    In Zoho: {presentConflictValue(conflict.field, conflict.zohoValue) ?? "Empty"} ·
                    In LAX: {presentConflictValue(conflict.field, conflict.laxValue) ?? "Empty"}
                    {conflict.resolvedAt ? (
                      <>
                        {" · "}
                        <StaffDate value={conflict.resolvedAt} />
                      </>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </DetailPage>
      {offerOnLaxArt.dialog}
      {offerAtAuction.dialog}
    </>
  );
}
