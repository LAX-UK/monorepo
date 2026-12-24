"use client";

import { FOCUS_RING, MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import { TextLink } from "@auction/ui/lax/text-link";
import Link from "next/link";
import { type CSSProperties, type ReactNode, useCallback, useId, useMemo, useState } from "react";
import { previewLayerStyle } from "../media/media-preview-layer.js";
import { ResponsiveImg } from "../media/responsive-img.js";
import {
  HANG_DESKTOP_FIT_PX,
  HANG_MAX_WORKS,
  HANG_SCROLL_FROM_COUNT,
  type HangLayout,
  type HangWorkInput,
  solveHangLayout,
} from "./hang-layout.js";
import { MarketingHangArrows } from "./marketing-hang-arrows.js";
import { MarketingHangFigure } from "./marketing-hang-figure.js";
import { MarketingHangFooter } from "./marketing-hang-footer.js";
import { useHangScroll } from "./use-hang-scroll.js";

/** The preview or plate behind a hung picture while it loads, covering the box like the picture. */
function hangPreviewStyle(
  blurDataURL: string | undefined,
  plate: string | undefined,
): CSSProperties | undefined {
  const layer = previewLayerStyle(blurDataURL, plate);
  return layer
    ? {
        ...layer,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }
    : undefined;
}

export type MarketingHangWork = HangWorkInput & {
  href: string;
  imageSrc: string;
  /** Resized files to choose from, so the browser fetches one that fits the box. */
  imageSrcSet?: string | undefined;
  /**
   * What `imageSrcSet` means in layout terms. Left out, it is the width the wall solved for this
   * work (they differ a great deal: a small print is far narrower than a large one).
   */
  imageSizes?: string | undefined;
  /** Source picture size in pixels, so the box is sized before the picture arrives. */
  sourceWidthPx?: number | null | undefined;
  /**
   * Draws the work on a sheet of paper: the margin as a share of the box's width. The box then
   * is the sheet, so `aspect` and `longSideCm` describe the sheet and the picture sits inside it.
   */
  sheetInset?: number | undefined;
  /** The stored preview, drawn under the picture while it loads; absent when none is stored. */
  blurDataURL?: string | undefined;
  /** The picture's main colour as `#rrggbb`, drawn under it when there is no preview. */
  plate?: string | undefined;
  /** The wall label beside the work. A live label can swap its text in place. */
  label: ReactNode;
};

export type MarketingHangSeeAll = {
  href: string;
  /** The link beside the arrows and under the wall on a phone: "See all 8 lots". */
  label: string;
  /** The end tile of a scroll row; omit to end the row at the last work. */
  tile?: { title: string; note?: string } | undefined;
};

export type MarketingHangProps = {
  title: ReactNode;
  headingLevel?: 2 | 3;
  /**
   * The line under the title: "8 lots · hung at true relative scale". A function receives the
   * mode the wall settled on, so the line can say "Not to scale" when sizes are missing.
   */
  meta?: ReactNode | ((mode: HangLayout["mode"]) => ReactNode);
  works: readonly MarketingHangWork[];
  seeAll?: MarketingHangSeeAll | undefined;
  /** A single work beside a 170 cm figure. For the sale page; a home page leaves one work out. */
  figure?: boolean;
  /** Right-hand note under the wall on desktop. */
  footerNote?: ReactNode;
  /** Accessible name of the row of works. */
  rowLabel?: string;
  /**
   * `compact` (default) is the sale page's heading; `section` is a home-page section heading
   * (24/30 on a phone, 40/48 on a desktop), the same as the sections around it.
   */
  headingSize?: "compact" | "section";
  /** Keeps the heading for assistive technology only, when a tab or label already names the sale. */
  hideTitle?: boolean;
  /** Called once per work, with its address, when its resized files were refused and the original took over. */
  onImageFallback?: ((src: string) => void) | undefined;
  className?: string;
  /** An id and data attributes for the section, so a page or a test can find it. */
  sectionProps?: { id?: string; [attribute: `data-${string}`]: string | undefined };
};

const HEADING_SIZE = {
  compact: "text-[22px] leading-7 sm:text-[28px] sm:leading-9",
  section: "text-2xl leading-[30px] md:text-[40px] md:leading-[48px]",
} as const;

/** The gutter used by the page shell, so the wall lines up with the sections around it. */
const GUTTER_VARS =
  "[--hang-gutter:1rem] md:[--hang-gutter:1.5rem] lg:[--hang-gutter:2.5rem] [--hang-inset:max(var(--hang-gutter),calc((100%-var(--container-max,1440px))/2+var(--hang-gutter)))] [scroll-padding-inline:var(--hang-inset)]" as const;

function wallVars(desktop: HangLayout, phone: HangLayout): CSSProperties {
  const vars: Record<string, string> = {
    "--slot-d": `${desktop.slotHeight}px`,
    "--slot-m": `${phone.slotHeight}px`,
  };
  if (desktop.figure && phone.figure) {
    vars["--fw-d"] = `${desktop.figure.width}px`;
    vars["--fh-d"] = `${desktop.figure.height}px`;
    vars["--fw-m"] = `${phone.figure.width}px`;
    vars["--fh-m"] = `${phone.figure.height}px`;
  }
  return vars as CSSProperties;
}

/** The width each of the two solved layouts draws a work at, as the `sizes` of its picture. */
function workSizes(desktop: HangLayout, phone: HangLayout, index: number): string {
  const d = Math.round(desktop.items[index]?.width ?? 0);
  const m = Math.round(phone.items[index]?.width ?? 0);
  return `(min-width: 640px) ${d}px, ${m}px`;
}

function workVars(
  desktop: HangLayout,
  phone: HangLayout,
  index: number,
  sheetInset: number | undefined,
): CSSProperties {
  const d = desktop.items[index];
  const m = phone.items[index];
  return {
    ...(sheetInset ? { "--sheet-inset": String(sheetInset) } : {}),
    "--w-d": `${d?.width ?? 0}px`,
    "--h-d": `${d?.height ?? 0}px`,
    "--w-m": `${m?.width ?? 0}px`,
    "--h-m": `${m?.height ?? 0}px`,
  } as CSSProperties;
}

/**
 * The works of a sale hung at their real relative size on a warm paper wall, each with a wall
 * label. One pixels-per-centimetre factor scales the wall, so size is felt; where sizes are
 * missing the wall says "Not to scale". Six or more works scroll sideways with arrows beside
 * "See all"; on a phone the row is always a swipe row. Layout is solved once for desktop and once
 * for a phone and switched with CSS, so the first paint is right at every width.
 */
export function MarketingHang({
  title,
  headingLevel = 2,
  meta,
  works: allWorks,
  seeAll,
  figure = false,
  footerNote,
  rowLabel = "Works on the wall, scrolls sideways",
  headingSize = "compact",
  hideTitle = false,
  onImageFallback,
  className,
  sectionProps,
}: MarketingHangProps) {
  const headingId = useId();
  const rowId = useId();
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const dropWork = useCallback((id: string) => setFailed((prev) => new Set(prev).add(id)), []);
  const scroll = useHangScroll();

  const works = useMemo(
    () => allWorks.filter((w) => !failed.has(w.id)).slice(0, HANG_MAX_WORKS),
    [allWorks, failed],
  );
  const scrolls = works.length >= HANG_SCROLL_FROM_COUNT;
  const withFigure = figure && works.length === 1;

  const { desktop, phone } = useMemo(() => {
    const inputs: HangWorkInput[] = works.map(
      ({ id, aspect, longSideCm, sourceHeightPx }): HangWorkInput => ({
        id,
        aspect,
        longSideCm,
        sourceHeightPx,
      }),
    );
    return {
      desktop: solveHangLayout(inputs, {
        viewport: "desktop",
        figure: withFigure,
        fitWidth: scrolls ? undefined : HANG_DESKTOP_FIT_PX,
      }),
      phone: solveHangLayout(inputs, { viewport: "phone", figure: withFigure }),
    };
  }, [works, scrolls, withFigure]);

  if (works.length === 0) return null;

  const Heading = headingLevel === 2 ? "h2" : "h3";
  const scrollable = scroll.canScrollStart || scroll.canScrollEnd;

  return (
    <section
      aria-labelledby={headingId}
      className={cn("pt-10 sm:pt-14", className)}
      {...sectionProps}
    >
      <div
        className={cn(
          MARKETING_PAGE_SHELL,
          "flex flex-col items-start gap-0.5 sm:flex-row sm:items-end sm:justify-between sm:gap-6",
        )}
      >
        <div className="min-w-0">
          <Heading
            id={headingId}
            className={cn(
              "font-headline font-medium tracking-[-0.01em] text-on-surface",
              hideTitle ? "sr-only" : HEADING_SIZE[headingSize],
            )}
          >
            {title}
          </Heading>
          {meta ? (
            <p
              className={cn(
                "font-body text-[13px] leading-5 text-on-surface-variant sm:text-sm",
                hideTitle ? "" : "mt-0.5 sm:mt-1",
              )}
            >
              {typeof meta === "function" ? meta(desktop.mode) : meta}
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-4 max-sm:hidden">
          {seeAll ? (
            <TextLink href={seeAll.href} Link={Link}>
              {seeAll.label}
            </TextLink>
          ) : null}
          {scrolls ? (
            <MarketingHangArrows
              controls={rowId}
              canScrollStart={scroll.canScrollStart}
              canScrollEnd={scroll.canScrollEnd}
              onPage={scroll.scrollPage}
              previousLabel="Previous works"
              nextLabel="Next works"
            />
          ) : null}
        </div>
      </div>

      <div className="relative mt-4 overflow-hidden bg-[var(--color-surface-paper,#f6f4ee)] pt-4 pb-2 sm:mt-6 sm:pt-10 sm:pb-5">
        {/* The row scrolls, so it takes focus when there is more to reach and answers the arrow keys. */}
        <section
          ref={scroll.ref}
          id={rowId}
          aria-label={rowLabel}
          tabIndex={scrollable ? 0 : undefined}
          onKeyDown={scroll.onKeyDown}
          data-lenis-prevent-horizontal
          className={cn(
            "snap-x snap-proximity overflow-x-auto overflow-y-hidden overscroll-x-contain py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
            GUTTER_VARS,
          )}
        >
          <ul
            className={cn(
              "m-0 flex w-max min-w-full list-none items-start gap-7 p-0 sm:gap-14",
              !scrolls && "sm:[justify-content:safe_center]",
            )}
            style={{
              ...wallVars(desktop, phone),
              paddingInline: "var(--hang-inset)",
            }}
          >
            {withFigure && desktop.figure ? (
              <li className="flex-none self-end">
                <span className="block h-[var(--fh-m)] w-[var(--fw-m)] sm:h-[var(--fh-d)] sm:w-[var(--fw-d)]">
                  <MarketingHangFigure />
                </span>
                <span className="mt-3 block font-body text-xs leading-4 text-on-surface-variant sm:mt-[18px]">
                  Figure, 170 cm
                </span>
              </li>
            ) : null}
            {works.map((work, i) => (
              <li
                key={work.id}
                className="w-[max(var(--w-m),140px)] flex-none snap-start sm:w-[max(var(--w-d),168px)]"
                style={workVars(desktop, phone, i, work.sheetInset)}
              >
                <Link
                  href={work.href}
                  className={cn(
                    "group block rounded-sm outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring",
                  )}
                >
                  <figure className="m-0 flex flex-col">
                    <span className="flex h-[var(--slot-m)] items-center sm:h-[var(--slot-d)]">
                      <span
                        className={cn(
                          // marketing-hang-art: the hover shadow fades in as a layer of its own
                          // (marketing-ui.css), so no shadow is animated (motion.md, MO15).
                          "marketing-hang-art relative block flex-none shadow-[var(--hang-art-shadow)]",
                          work.sheetInset
                            ? "box-border ring-1 ring-[var(--color-work-mat-edge,transparent)] h-[var(--h-m)] w-[var(--w-m)] bg-surface p-[calc(var(--w-m)*var(--sheet-inset))] sm:h-[var(--h-d)] sm:w-[var(--w-d)] sm:p-[calc(var(--w-d)*var(--sheet-inset))]"
                            : "bg-surface-container-low",
                        )}
                      >
                        <ResponsiveImg
                          src={work.imageSrc}
                          srcSet={work.imageSrcSet}
                          sizes={work.imageSizes ?? workSizes(desktop, phone, i)}
                          onFallback={onImageFallback}
                          // alt: inside the link whose wall label names the work
                          alt=""
                          width={work.sourceWidthPx ?? undefined}
                          height={work.sourceHeightPx ?? undefined}
                          loading="lazy"
                          decoding="async"
                          style={hangPreviewStyle(work.blurDataURL, work.plate)}
                          onError={() => dropWork(work.id)}
                          className={cn(
                            "block object-cover",
                            work.sheetInset
                              ? "size-full"
                              : "h-[var(--h-m)] w-[var(--w-m)] sm:h-[var(--h-d)] sm:w-[var(--w-d)]",
                          )}
                        />
                      </span>
                    </span>
                    <figcaption className="mt-3 max-w-[168px] sm:mt-[18px] sm:max-w-[220px]">
                      {work.label}
                    </figcaption>
                  </figure>
                </Link>
              </li>
            ))}
            {scrolls && seeAll?.tile ? (
              <li className="flex-none snap-start self-center">
                <Link
                  href={seeAll.href}
                  className={cn(
                    "flex size-[140px] flex-col items-start justify-center gap-1.5 border border-outline p-4 sm:size-44 sm:p-5",
                    "text-on-surface hover:bg-surface-container-low",
                    FOCUS_RING,
                  )}
                >
                  <span className="font-headline text-[15px] font-medium leading-[22px]">
                    {seeAll.tile.title}
                  </span>
                  {seeAll.tile.note ? (
                    <span className="font-body text-[13px] leading-5 text-on-surface-variant">
                      {seeAll.tile.note}
                    </span>
                  ) : null}
                </Link>
              </li>
            ) : null}
          </ul>
        </section>
        {scroll.canScrollEnd ? (
          <div
            aria-hidden
            data-hang-fade
            className="pointer-events-none absolute inset-y-0.5 right-0.5 w-24"
            style={{
              background:
                "linear-gradient(90deg, transparent, var(--color-surface-paper, #f6f4ee))",
            }}
          />
        ) : null}
        <div className={cn(MARKETING_PAGE_SHELL)}>
          <MarketingHangFooter desktop={desktop} phone={phone} note={footerNote} />
        </div>
      </div>

      {seeAll ? (
        <div className="flex justify-center px-4 pt-1 sm:hidden">
          <TextLink href={seeAll.href} Link={Link} className="min-h-11 items-center">
            {seeAll.label}
          </TextLink>
        </div>
      ) : null}
    </section>
  );
}
