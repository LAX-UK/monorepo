import { viewerIntent } from "@/components/artwork-viewer/viewer-intent";
import { MediaImage } from "@/components/ui/media-image";
import type { LotPageView } from "@/lib/lot-page/build-lot-page-view";
import {
  BUYER_PREMIUM_CONDITIONS_HREF,
  CONDITIONS_OF_BUSINESS_LABEL,
} from "@/lib/lot/buyer-premium-copy";
import { Button } from "@auction/ui/lax/button";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode, TouchEvent } from "react";
import { useRef } from "react";
import { LotQuickLookDeckNav } from "./lot-quick-look-deck-nav";
import {
  type DeckDirection,
  deckEnterClass,
  resolveQuickLookImages,
} from "./quick-look-dialog-utils";
import { QuickLookPriceBlock } from "./quick-look-price";
import { distinctDescription, quickLookFactsLine } from "./quick-look-view";
import type { LotQuickLookVM } from "./types";

/** The conditions open in place of the quick look's history entry, like View lot. */
function ReplaceLink(props: ComponentProps<typeof Link>) {
  return <Link {...props} replace />;
}

/** "Lot 4" and the lot page's own status badge: the neutral badge with the live dot when live. */
function QuickLookStatusRow({
  vm,
  view,
  statusId,
  enriching,
}: {
  vm: LotQuickLookVM;
  view: LotPageView | null;
  statusId: string;
  enriching: boolean;
}) {
  // A lot whose status is not known yet has no badge: a placeholder bar while it is read.
  const badge = vm.pending ? null : view?.badge;
  return (
    <div
      id={statusId}
      className="flex min-h-6 shrink-0 flex-wrap items-center gap-2 text-lax-13 leading-5 font-medium text-lax-muted"
    >
      {vm.lotLabel ? <span>{vm.lotLabel}</span> : null}
      {badge ? (
        <StatusBadge
          tone={badge.tone}
          live={badge.dot && badge.tone === "neutral"}
          {...(badge.dot ? { shape: "dot" as const } : {})}
        >
          {badge.label}
        </StatusBadge>
      ) : vm.pending && enriching ? (
        <Skeleton className="block h-5 w-20" />
      ) : null}
    </div>
  );
}

function QuickLookImageStrip({
  vm,
  activeIndex,
  onSelect,
  enriching,
  inDock = false,
}: {
  vm: LotQuickLookVM;
  activeIndex: number;
  onSelect: (index: number) => void;
  enriching: boolean;
  inDock?: boolean;
}) {
  const images = resolveQuickLookImages(vm);
  if (images.length <= 1) {
    if (!enriching) return null;
    return (
      <div
        className={cn("lax-skeleton h-12 rounded-md bg-lax-sunken", inDock ? "mx-3 mb-2" : "mt-3")}
        aria-hidden
      />
    );
  }

  return (
    <ul
      className={cn(
        "flex list-none gap-2 overflow-x-auto px-3 pb-2",
        inDock ? "pt-2" : "mt-3 pb-1",
      )}
    >
      {images.map((src, index) => (
        <li key={src} className="shrink-0">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onSelect(index)}
            className={cn(
              "relative h-auto min-h-0 overflow-hidden border-2 p-0 in-data-[lax-density=client]:px-0 font-normal transition-[opacity,border-color] focus-visible:border-inherit focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-0 focus-visible:ring-offset-0",
              index === activeIndex
                ? "border-primary hover:bg-transparent"
                : "border-transparent opacity-70 hover:opacity-100 hover:bg-transparent",
            )}
            aria-label={`Show image ${index + 1}`}
            aria-current={index === activeIndex ? "true" : undefined}
          >
            <MediaImage
              src={src}
              // alt: thumbnail inside a button already named "Show image n"
              alt=""
              label="Lot artwork thumbnail"
              className="size-full"
              imgClassName="size-full object-cover"
              sizes="48px"
            />
          </Button>
        </li>
      ))}
    </ul>
  );
}

type QuickLookBodyProps = {
  vm: LotQuickLookVM;
  enriching: boolean;
  deckDirection: DeckDirection;
  imageIndex: number;
  onImageIndexChange: (index: number) => void;
  /** Opens the full-screen viewer, growing from the hero picture. */
  /** The picture to grow from, and the hero button, which focus returns to when the viewer closes. */
  onHeroClick: (hero: HTMLElement, opener: HTMLElement) => void;
  deckNav?: ReactNode;
};

export function QuickLookBody({
  vm,
  enriching,
  deckDirection,
  imageIndex,
  onImageIndexChange,
  onHeroClick,
  deckNav,
}: QuickLookBodyProps) {
  const touchStartX = useRef<number | null>(null);
  const images = resolveQuickLookImages(vm);
  const heroSrc = images[imageIndex] ?? vm.imageUrl;
  const showGalleryDock = images.length > 1 || enriching;

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    if (touchStartX.current == null || images.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX == null) return;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 40) return;
    if (delta < 0 && imageIndex < images.length - 1) onImageIndexChange(imageIndex + 1);
    if (delta > 0 && imageIndex > 0) onImageIndexChange(imageIndex - 1);
  }

  return (
    <div
      className={cn(
        "grid min-h-0 shrink-0 bg-lax-sunken lg:min-h-0 lg:flex-1",
        showGalleryDock ? "grid-rows-[minmax(0,1fr)_auto]" : "grid-rows-[minmax(0,1fr)]",
        deckEnterClass(deckDirection),
      )}
    >
      <div
        className="relative flex min-h-0 w-full items-center justify-center overflow-hidden h-[42dvh] max-h-[58dvh] sm:aspect-square sm:h-auto sm:max-h-[50vh] lg:min-h-[22rem] lg:h-auto lg:max-h-none"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {deckNav}
        <Button
          type="button"
          variant="ghost"
          onClick={(event) =>
            onHeroClick(
              event.currentTarget.querySelector("img") ?? event.currentTarget,
              event.currentTarget,
            )
          }
          {...viewerIntent}
          className="absolute inset-0 z-0 h-full min-h-0 w-full cursor-zoom-in rounded-none border-0 p-0 in-data-[lax-density=client]:px-0 hover:bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:ring-0 focus-visible:ring-offset-0"
          aria-label={`View larger, ${vm.title}`}
        >
          <MediaImage
            key={`${vm.id}-${heroSrc ?? "empty"}`}
            src={heroSrc}
            alt={vm.imageAlt}
            label="Lot artwork"
            className="pointer-events-none absolute inset-0 size-full"
            imgClassName="size-full object-contain object-center"
            sizes="(max-width: 640px) 100vw, 480px"
            priority
          />
        </Button>
      </div>

      {showGalleryDock ? (
        <div className="isolate flex shrink-0 flex-col border-t border-lax-line bg-lax-surface">
          {images.length > 1 ? (
            <div className="flex h-9 shrink-0 items-center justify-end border-b border-lax-line px-3">
              <span
                className="inline-flex min-w-[3.25rem] items-center justify-center rounded-full bg-lax-sunken px-2.5 py-0.5 text-lax-12 font-medium tabular-nums text-lax-fg"
                aria-live="polite"
                aria-atomic="true"
              >
                {imageIndex + 1} / {images.length}
              </span>
            </div>
          ) : null}
          <QuickLookImageStrip
            vm={vm}
            activeIndex={imageIndex}
            onSelect={onImageIndexChange}
            enriching={enriching}
            inDock
          />
        </div>
      ) : null}
    </div>
  );
}

type QuickLookMetaPanelProps = {
  vm: LotQuickLookVM;
  view: LotPageView | null;
  enriching: boolean;
  deckDirection: DeckDirection;
  contextLabel: string;
  contextId: string;
  statusId: string;
  deckIndex: number;
  deckLength: number;
  onClose: () => void;
  /** The close button's words (`quickLookBackLabel`); "Back" when the opener gives none. */
  backLabel?: string;
  /** The link through to the full lot page, shown in the panel's first row. */
  headerAction?: ReactNode;
  /** Called by in-panel links that navigate, so they close the quick look and take its entry. */
  onCtaNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
  onDeckPrev: () => void;
  onDeckNext: () => void;
};

export function QuickLookMetaPanel({
  vm,
  view,
  enriching,
  deckDirection,
  contextLabel,
  contextId,
  statusId,
  deckIndex,
  deckLength,
  onClose,
  backLabel = "Back",
  headerAction,
  onCtaNavigate,
  onDeckPrev,
  onDeckNext,
}: QuickLookMetaPanelProps) {
  const facts = quickLookFactsLine(vm);
  const description = distinctDescription(vm.medium, vm.subtitle);
  return (
    <div className="flex min-h-0 flex-1 flex-col lg:max-w-[28rem] lg:flex-none lg:basis-[28rem]">
      {/* One aligned row: eyebrow, Back, View lot. On a desktop dialog the kit's
          Close sits at the row's right end, so the row leaves room for it. */}
      <div className="flex min-h-11 shrink-0 items-center justify-between gap-2 px-5 pt-3 md:pr-16 sm:px-6 sm:pt-3">
        <p
          id={contextId}
          className="m-0 min-w-0 truncate text-lax-13 leading-5 font-medium text-lax-muted"
        >
          {contextLabel}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            {backLabel}
          </Button>
          {headerAction}
        </div>
      </div>

      <div
        key={`meta-${vm.id}`}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-2 pb-4 sm:px-6",
          deckEnterClass(deckDirection),
        )}
      >
        <div className="quick-look-stagger flex flex-col gap-4">
          <QuickLookStatusRow vm={vm} view={view} statusId={statusId} enriching={enriching} />

          <div className="space-y-1">
            <h2
              className="m-0 line-clamp-2 text-left font-lax-display text-lax-24 font-semibold leading-8 tracking-tight text-lax-fg"
              aria-describedby={`${contextId} ${statusId}`}
            >
              {vm.title}
            </h2>
            {description ? (
              <p className="m-0 line-clamp-2 text-left text-lax-14 leading-5 text-lax-muted">
                {description}
              </p>
            ) : null}
          </div>

          {facts ? (
            <p className="m-0 text-lax-14 leading-5 text-lax-muted">{facts}</p>
          ) : enriching ? (
            <div className="lax-skeleton h-4 w-2/3 rounded bg-lax-sunken" aria-hidden />
          ) : null}

          <QuickLookPriceBlock vm={vm} view={view} enriching={enriching} />

          {vm.buyersPremiumHint ? (
            <p className="m-0 text-lax-13 leading-5 text-lax-muted">
              {vm.buyersPremiumHint}.{" "}
              <TextLink
                href={BUYER_PREMIUM_CONDITIONS_HREF}
                Link={ReplaceLink}
                onClick={onCtaNavigate}
                className="whitespace-nowrap"
              >
                {CONDITIONS_OF_BUSINESS_LABEL}
              </TextLink>
            </p>
          ) : null}

          {deckLength > 1 ? (
            <LotQuickLookDeckNav
              className="lg:hidden"
              deckIndex={deckIndex}
              deckLength={deckLength}
              onPrev={onDeckPrev}
              onNext={onDeckNext}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
