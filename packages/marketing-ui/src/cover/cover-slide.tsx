"use client";

import { cn } from "@auction/ui";
import { ButtonLink, TextLink } from "@auction/ui/lax";
import { Check, Clock, Info } from "lucide-react";
import { type CSSProperties, type ElementType, useState } from "react";
import { CoverAlertField } from "./cover-alert.js";
import { CoverFilmButton, CoverFilmPlayer } from "./cover-film.js";
import { coverSettles } from "./cover-motion.js";
import {
  ON_IMAGE_BADGE,
  ON_IMAGE_DARK_THEME,
  PHONE_IMAGE_BADGE,
  onImageButton,
  onImageFocus,
} from "./cover-on-image.js";
import { CoverPager } from "./cover-pager.js";
import { CoverPhoto, CoverPlate } from "./cover-picture.js";
import {
  CREDIT_BAND_HEIGHT_PX,
  coverTextVars,
  creditBandBackground,
  darkThemeTextVars,
  scrimBackground,
  scrimsForPhoto,
} from "./cover-scrim.js";
import type { PhotoScrims } from "./cover-scrim.js";
import { CoverSeasons } from "./cover-seasons.js";
import { CoverTimeLine } from "./cover-time-line.js";
import { coverTitleClass } from "./cover-type-scale.js";
import type {
  CoverMedia,
  CoverSide,
  CoverSlide,
  CoverSrcSetFor,
  CoverTone,
} from "./cover-types.js";

const BADGE_BASE =
  "inline-flex h-5 shrink-0 items-center rounded-[4px] px-2 font-body text-xs font-medium leading-4";

/**
 * The widest the type column may be beside a plate: the near half of the cover less the page
 * gutter and a gap, so the title wraps instead of running under the picture at any width.
 */
export const PLATE_TEXT_CAP = "md:max-w-[min(640px,calc(50%-4.5rem))]";

const PLATE_NARROW_TITLE =
  "md:max-[1023px]:text-[32px] md:max-[1023px]:leading-[40px] md:max-[1023px]:tracking-[-0.015em]";

/** What the cover is drawn on: a photograph, a plate, or nothing but the page. */
type Ground =
  | {
      mode: "photo";
      media: Extract<CoverMedia, { kind: "photo" }>;
      tone: CoverTone;
      scrims: PhotoScrims;
    }
  | {
      mode: "plate";
      media: Extract<CoverMedia, { kind: "plate" }>;
      tone: CoverTone;
      /** The field and the type switch to a deep field and light type in the dark theme. */
      swap: boolean;
    }
  | { mode: "type" };

function groundFor(media: CoverMedia | null): Ground {
  if (!media) return { mode: "type" };
  if (media.kind === "plate") {
    return {
      mode: "plate",
      media,
      tone: media.tone,
      swap: media.tone === "dark" && Boolean(media.fieldDark),
    };
  }
  const scrims = scrimsForPhoto(media);
  return scrims ? { mode: "photo", media, tone: scrims.tone, scrims } : { mode: "type" };
}

/** Steady for the header, then a short fade into the picture. */
export const HEADER_BAND_FADE = "2.75rem";
const HEADER_BAND_STYLE: CSSProperties = {
  height: `calc(var(--header-height) + ${HEADER_BAND_FADE})`,
  backgroundImage: `linear-gradient(to bottom, rgb(0 0 0 / 0.6) 0, rgb(0 0 0 / 0.6) var(--header-height), transparent calc(var(--header-height) + ${HEADER_BAND_FADE}))`,
};

/** Whether this media is drawn as a photograph (the only cover that goes under the header). */
export function coverIsPhoto(media: CoverMedia | null): boolean {
  return groundFor(media).mode === "photo";
}

/** The scrim and credit band for each desktop size; the wide pair shows from 1600px. */
function Scrims({ scrims, side }: { scrims: PhotoScrims; side: CoverSide }) {
  const sizes = [
    {
      setting: scrims.desktop,
      className: scrims.wide ? "md:block min-[1600px]:hidden" : "md:block",
    },
    ...(scrims.wide ? [{ setting: scrims.wide, className: "min-[1600px]:block" }] : []),
  ];
  return (
    <>
      {sizes.map(({ setting, className }) => (
        <div
          key={className}
          aria-hidden
          className={cn("pointer-events-none absolute inset-0 hidden", className)}
        >
          <div
            data-cover-scrim=""
            className="absolute inset-0"
            style={{
              backgroundImage: scrimBackground({
                side,
                tone: setting.tone,
                strength: setting.strength,
              }),
            }}
          />
          <div
            data-cover-credit-band=""
            className="absolute inset-x-0 bottom-0"
            style={{
              height: CREDIT_BAND_HEIGHT_PX,
              backgroundImage: creditBandBackground({
                tone: setting.tone,
                creditBand: setting.creditBand,
              }),
            }}
          />
        </div>
      ))}
    </>
  );
}

/** The live dot: the status badge's red dot, with the kit's live-dot pulse (still under reduced motion). */
function LiveDot() {
  return (
    <span
      aria-hidden
      className="lax-live-dot-pulse mr-1.5 size-1.5 shrink-0 rounded-full bg-[var(--lax-live-dot,#e83030)]"
    />
  );
}

function Badge({ label, live, ground }: { label: string; live: boolean; ground: Ground }) {
  const surface =
    ground.mode === "type"
      ? "md:bg-on-surface md:text-surface"
      : cn(
          ON_IMAGE_BADGE[ground.tone],
          ground.mode === "plate" && ground.swap && ON_IMAGE_DARK_THEME.badge,
        );
  return (
    <>
      {/* On a phone the badge sits on the picture; this copy is for screen readers there. */}
      <span className={cn(BADGE_BASE, "bg-on-surface text-surface max-md:sr-only", surface)}>
        {live ? <LiveDot /> : null}
        {label}
      </span>
    </>
  );
}

const STATUS_ICON = { check: Check, clock: Clock, info: Info } as const;

function StatusIcon({ icon }: { icon: keyof typeof STATUS_ICON }) {
  const Icon = STATUS_ICON[icon];
  return <Icon aria-hidden className="size-4 shrink-0" />;
}

export type CoverSlideViewProps = {
  slide: CoverSlide;
  media: CoverMedia | null;
  Link: ElementType | undefined;
  priority: boolean;
  /** Resized files for the cover's photographs, when the page can make them. */
  srcSetFor?: CoverSrcSetFor | undefined;
  onSrcSetFallback?: ((src: string) => void) | undefined;
  /** The cover starts under a transparent header: same layout for every slide of the cover. */
  underHeader?: boolean;
  onMediaFail: () => void;
  pager: { index: number; count: number; onStep: (direction: 1 | -1) => void } | null;
  group: { label: string } | null;
};

/** One slide of the cover: the picture, the scrim and the type, in one DOM for every width. */
export function CoverSlideView({
  slide,
  media,
  Link,
  priority,
  srcSetFor,
  onSrcSetFallback,
  underHeader = false,
  onMediaFail,
  pager,
  group,
}: CoverSlideViewProps) {
  const ground = groundFor(media);
  // Text before the picture on a phone: the picture then starts below the type, not under the header.
  const textFirst = slide.textFirstOnPhone === true && ground.mode !== "type";
  const pictureUnderHeader = underHeader && !textFirst;
  const side: CoverSide = ground.mode === "type" ? "left" : ground.media.side;
  const onImage = ground.mode === "type" ? null : ground.tone;
  const swap = ground.mode === "plate" && ground.swap;
  const textLeft = side === "left";
  const vars: CSSProperties | undefined = onImage
    ? ({
        ...coverTextVars(onImage),
        ...(swap ? darkThemeTextVars() : {}),
      } as CSSProperties)
    : undefined;
  const settles = coverSettles(media);
  const [playing, setPlaying] = useState(false);
  const creditNode = slide.credit ? (
    slide.credit.href ? (
      <TextLink
        href={slide.credit.href}
        {...(Link ? { Link } : {})}
        className={cn(
          "inline max-w-full truncate text-xs font-normal leading-4 text-inherit",
          onImage && onImageFocus(onImage, swap),
        )}
      >
        {slide.credit.text}
      </TextLink>
    ) : (
      slide.credit.text
    )
  ) : null;

  const picture = (
    <>
      {ground.mode === "type" ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 hidden bg-[radial-gradient(ellipse_70%_120%_at_88%_100%,var(--color-surface-container,transparent),transparent_70%)] md:block",
            settles && "marketing-cover-settle",
          )}
        />
      ) : (
        <div
          className={cn(
            "relative overflow-hidden bg-surface-container md:absolute md:inset-0 md:h-auto",
            pictureUnderHeader ? "h-[calc(340px+var(--header-height))]" : "h-[340px]",
          )}
          data-cover-media=""
        >
          <div className={cn("absolute inset-0", settles && "marketing-cover-settle")}>
            {ground.mode === "photo" ? (
              <CoverPhoto
                media={ground.media}
                priority={priority}
                srcSetFor={srcSetFor}
                onFallback={onSrcSetFallback}
                onFail={onMediaFail}
              />
            ) : (
              <CoverPlate
                media={ground.media}
                credit={creditNode}
                priority={priority}
                onFallback={onSrcSetFallback}
                onFail={onMediaFail}
              />
            )}
          </div>
          {ground.mode === "photo" ? <Scrims scrims={ground.scrims} side={side} /> : null}
          {slide.badge ? (
            <span
              aria-hidden
              className={cn(
                BADGE_BASE,
                PHONE_IMAGE_BADGE,
                "absolute left-4 md:hidden",
                pictureUnderHeader ? "top-[calc(var(--header-height)+1rem)]" : "top-4",
              )}
            >
              {slide.badgeLive ? <LiveDot /> : null}
              {slide.badge}
            </span>
          ) : null}
        </div>
      )}

      {slide.credit ? (
        <p
          className={cn(
            "relative min-w-0 truncate px-4 pt-3 font-body text-xs leading-4 text-on-surface-variant",
            "md:absolute md:bottom-6 md:max-w-[520px] md:p-0 md:text-[color:var(--cover-credit)]",
            onImage && ground.mode === "photo"
              ? textLeft
                ? "md:right-10"
                : "md:left-10"
              : "md:hidden",
          )}
        >
          {creditNode}
        </p>
      ) : null}
    </>
  );

  const textBlock = (
    <div
      className={cn(
        "relative flex flex-col px-4 pb-8 pt-5",
        "md:absolute md:bottom-14 md:w-[640px] md:max-w-[calc(100%-5rem)] md:p-0",
        // The plate fills the far half, so the type stays in the near half and never meets it.
        ground.mode === "plate" && PLATE_TEXT_CAP,
        textLeft ? "md:left-10" : "md:right-10",
        // Ahead of the picture in the markup, so it must stay above it where both are absolute.
        textFirst && "md:z-[2]",
      )}
    >
      {slide.badge || slide.time ? (
        <p className="mb-4 flex items-center gap-3 font-body text-[13px] leading-5 text-on-surface-variant md:text-sm md:text-[color:var(--cover-eyebrow)]">
          {slide.badge ? (
            <Badge label={slide.badge} live={slide.badgeLive === true} ground={ground} />
          ) : null}
          {slide.time ? <CoverTimeLine text={slide.time} tick={slide.timeTick} /> : null}
        </p>
      ) : null}
      <h1
        className={cn(
          "font-headline font-medium text-balance text-on-surface",
          onImage && "md:text-[color:var(--cover-title)]",
          coverTitleClass(slide.title),
          // A plate leaves the type only the near half; below 1024px that is too narrow for
          // the largest steps, so the title takes the smallest desktop step.
          ground.mode === "plate" && PLATE_NARROW_TITLE,
        )}
      >
        {slide.title}
      </h1>
      {slide.fact ? (
        <p className="mt-3 font-body text-[15px] leading-[22px] text-on-surface-variant md:max-w-[560px] md:text-[17px] md:leading-[26px] md:text-[color:var(--cover-sub)]">
          {slide.fact}
        </p>
      ) : null}
      {ground.mode === "type" && slide.seasons ? <CoverSeasons rows={slide.seasons} /> : null}
      {slide.status ? (
        <p className="mt-3 flex items-center gap-2 font-body text-sm leading-5 text-on-surface-variant md:text-[color:var(--cover-sub)]">
          <StatusIcon icon={slide.status.icon} />
          {slide.status.text}
        </p>
      ) : null}
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
        {slide.alert ? (
          <CoverAlertField
            alert={slide.alert}
            submitLabel={slide.primary.label}
            tone={onImage}
            swap={swap}
          />
        ) : (
          <ButtonLink
            href={slide.primary.href}
            {...(Link ? { Link } : {})}
            variant="primary"
            size="md"
            className={cn(
              "max-md:h-lax-control-lg max-md:w-full",
              onImage && [onImageButton(onImage, swap), onImageFocus(onImage, swap)],
            )}
          >
            {slide.primary.label}
          </ButtonLink>
        )}
        {slide.link ? (
          <TextLink
            href={slide.link.href}
            {...(Link ? { Link } : {})}
            className={cn(
              "max-md:min-h-11 max-md:justify-center",
              onImage && ["md:text-[color:var(--cover-link)]", onImageFocus(onImage, swap)],
            )}
          >
            {slide.link.label}
          </TextLink>
        ) : null}
        {slide.film && !playing ? (
          <CoverFilmButton tone={onImage} swap={swap} onPlay={() => setPlaying(true)} />
        ) : null}
      </div>
      {pager ? (
        <CoverPager
          index={pager.index}
          count={pager.count}
          tone={onImage}
          swap={swap}
          onStep={pager.onStep}
          className={cn(
            "mt-4 md:absolute md:bottom-[-40px] md:mt-0",
            textLeft ? "md:left-0" : "md:right-0",
          )}
        />
      ) : null}
    </div>
  );

  return (
    <div
      data-cover-mode={ground.mode}
      {...(swap ? { "data-cover-swap": "" } : {})}
      data-cover-side={side}
      {...(underHeader ? { "data-cover-under-header": "" } : {})}
      className={cn(
        "relative isolate md:overflow-hidden",
        underHeader
          ? "-mt-[var(--header-height)] md:h-[calc(640px+var(--header-height))] min-[1600px]:h-[calc(720px+var(--header-height))]"
          : "md:h-[640px] min-[1600px]:h-[720px]",
        ground.mode === "type" && "md:bg-surface-container-low",
        // A type-only slide has no picture to carry the header's height on a phone.
        underHeader && ground.mode === "type" && "max-md:pt-[var(--header-height)]",
        // Type first on a phone: clear the header and its fade (HEADER_BAND_FADE, written out so
        // Tailwind sees the class), so the band never lies over the label.
        underHeader && textFirst && "max-md:pt-[calc(var(--header-height)+2.75rem)]",
      )}
      style={vars}
      {...(group
        ? { role: "group", "aria-roledescription": "slide", "aria-label": group.label }
        : {})}
    >
      {underHeader ? (
        // The header's type is light over any picture, so a band holds 60% black for the full
        // height of the header (white type reaches 5.7:1 even over a white photograph), then fades
        // out. It is part of the layout for every slide, so a plate or plain slide gets it too.
        <div
          aria-hidden
          data-cover-header-scrim=""
          className="pointer-events-none absolute inset-x-0 top-0 z-[1]"
          style={HEADER_BAND_STYLE}
        />
      ) : null}
      {playing && slide.film ? (
        <CoverFilmPlayer
          film={slide.film}
          tone={onImage}
          swap={swap}
          onClose={() => setPlaying(false)}
        />
      ) : null}
      {textFirst ? (
        <>
          {textBlock}
          {picture}
        </>
      ) : (
        <>
          {picture}
          {textBlock}
        </>
      )}
    </div>
  );
}
