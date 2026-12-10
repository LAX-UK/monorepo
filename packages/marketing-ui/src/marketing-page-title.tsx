import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import type { CSSProperties, ReactNode } from "react";
import { MediaImage } from "./media/media-image.js";
import { type MarketingPageTitleChip, TitleChip } from "./page-title/title-chip.js";
import { type MarketingPageTitleCredit, TitleCredit } from "./page-title/title-credit.js";
import {
  OBJECT_FRAME,
  PHOTO_FRAME,
  PHOTO_SCRIM,
  PLAIN_DENSITY,
  TITLE_ALIGN,
  TITLE_LOOKS,
  type TitleAlign,
  UNDER_HEADER,
} from "./page-title/title-look.js";
import { TitlePicture } from "./page-title/title-picture.js";
import { TitleText } from "./page-title/title-text.js";

export type { MarketingPageTitleChip } from "./page-title/title-chip.js";
export type { MarketingPageTitleCredit } from "./page-title/title-credit.js";
export { TITLE_ACTION_CLASS } from "./page-title/title-action-class.js";

type MarketingPageTitleContent = {
  title: string;
  /** Where the page sits (e.g. Home / Sell). A slot: the page composes its own trail. */
  breadcrumb?: ReactNode;
  eyebrow?: string | null | undefined;
  subtitle?: string | null | undefined;
  chip?: MarketingPageTitleChip | null | undefined;
  /** Byline or facts, one line each (e.g. "Exhibition · 18 Aug – 27 Aug 2026"). */
  meta?: readonly string[] | undefined;
  /**
   * Controls under the text (e.g. a Follow button or links). On a picture they inherit the
   * band's colour; give kit buttons `TITLE_ACTION_CLASS` so they read on every look.
   */
  actions?: ReactNode;
  /**
   * `compact` trims the plain band's air for short pages (a title and at most one line); the
   * picture looks keep their height.
   */
  density?: "standard" | "compact" | undefined;
  className?: string | undefined;
};

type TitleImageSource = {
  src: string;
  /** Empty for a decorative photo; describe an object. */
  alt?: string;
};

type PictureLook = {
  /** Set when the band is the page's LCP element. */
  priority?: boolean;
  /** Names the lot or work shown, linked when it has an address. */
  credit?: MarketingPageTitleCredit;
};

export type MarketingPageTitleProps = MarketingPageTitleContent &
  (
    | {
        variant?: "plain";
        /** `start` lines the title up with a toolbar and list beneath it (data pages). */
        align?: TitleAlign;
      }
    /**
     * The shared media band: a 60% scrim with a 4px blur. Kept for lax.art's exhibition and story
     * pages until their band is checked against Figma; it shows the hatched frame if the picture
     * cannot load. New pages use `photo` or `object`.
     */
    | {
        variant: "media";
        image: { src: string; alt?: string };
        priority?: boolean;
      }
    /**
     * A picture across the band (500px on a computer, 320px on a phone) under a 40% scrim, no
     * blur, with the title centred in white. Falls back to the plain title when the picture is
     * missing or cannot load.
     */
    | ({
        variant: "photo";
        image: TitleImageSource & {
          /** The picture's dominant colour, shown while it loads. */
          color?: string;
        };
        /** The app's hero signal: registered while the picture is on screen, so the header can sit over it. */
        heroSignal?: ReactNode;
        /** Pull the band up under the fixed header (when the app's header is transparent over it). */
        underHeader?: boolean;
      } & PictureLook)
    /**
     * The whole object on the paper mat beside the title (above it on a phone), never cropped,
     * with a credit line. Falls back to the plain title when the picture is missing or cannot load.
     */
    | ({
        variant: "object";
        image: TitleImageSource;
      } & PictureLook)
  );

/*
 * Figma "Page titel" (875:19061). Scrim and on-media text read CSS variables with fallbacks so
 * products without the tokens still get Figma's 60% black scrim and white type.
 */
const MEDIA_SCRIM = "bg-[var(--color-scrim-page-title,rgb(0_0_0/0.6))]";
const MEDIA_TEXT = "text-[color:var(--color-hero-foreground,#fff)]";

function PlainTitle({
  content,
  density,
  align = "center",
  className,
}: {
  content: MarketingPageTitleContent;
  density: "standard" | "compact";
  align?: TitleAlign;
  className?: string | undefined;
}) {
  const styles = TITLE_LOOKS.plain;
  return (
    <header
      className={cn("group/title", styles.root, PLAIN_DENSITY[density], className)}
      data-variant="plain"
      data-density={density}
      data-align={align}
    >
      <div
        className={cn(
          styles.content,
          TITLE_ALIGN[align],
          align === "start" ? MARKETING_PAGE_SHELL : "mx-auto px-4",
        )}
      >
        <TitleText content={content} styles={styles} chipOnMedia={false} />
      </div>
    </header>
  );
}

function PhotoTitle({
  props,
  content,
}: {
  props: Extract<MarketingPageTitleProps, { variant: "photo" }>;
  content: MarketingPageTitleContent;
}) {
  const styles = TITLE_LOOKS.photo;
  const { image, priority, credit, heroSignal, underHeader, className } = props;
  const bg = image.color ? ({ "--title-picture-bg": image.color } as CSSProperties) : undefined;
  return (
    <header
      className={cn("group/title", styles.root, underHeader && UNDER_HEADER, className)}
      data-variant="photo"
      style={bg}
    >
      <TitlePicture
        src={image.src}
        alt={image.alt ?? ""}
        fit="cover"
        priority={priority}
        sizes="100vw"
        className={PHOTO_FRAME}
        overlay={<div aria-hidden className={PHOTO_SCRIM} />}
        credit={credit ? <TitleCredit credit={credit} placement="photo" /> : null}
        signal={heroSignal}
      />
      <div className={styles.content}>
        <TitleText content={content} styles={styles} chipOnMedia />
      </div>
    </header>
  );
}

function ObjectTitle({
  props,
  content,
}: {
  props: Extract<MarketingPageTitleProps, { variant: "object" }>;
  content: MarketingPageTitleContent;
}) {
  const styles = TITLE_LOOKS.object;
  const { image, priority, credit, className } = props;
  return (
    <header className={cn("group/title", styles.root, className)} data-variant="object">
      <div className={styles.content}>
        <div className="flex max-w-[560px] flex-col items-start gap-3.5 text-start group-has-[[data-title-picture-failed]]/title:max-w-none group-has-[[data-title-picture-failed]]/title:items-center group-has-[[data-title-picture-failed]]/title:text-center">
          <TitleText content={content} styles={styles} chipOnMedia={false} />
        </div>
        <figure className="order-first m-0 flex w-full flex-col gap-2.5 md:order-none md:justify-self-end">
          <TitlePicture
            src={image.src}
            alt={image.alt ?? ""}
            fit="contain"
            priority={priority}
            sizes="(min-width: 768px) 440px, 100vw"
            className={OBJECT_FRAME}
            credit={credit ? <TitleCredit credit={credit} placement="object" /> : null}
          />
        </figure>
      </div>
    </header>
  );
}

/** The legacy media band (see the `media` variant). */
function MediaTitle({
  props,
  content,
}: {
  props: Extract<MarketingPageTitleProps, { variant: "media" }>;
  content: MarketingPageTitleContent;
}) {
  const { title, eyebrow, subtitle, chip, meta, actions } = content;
  const lines = meta?.filter((line) => line.trim()) ?? [];
  return (
    <header
      className={cn(
        "relative isolate flex min-h-[400px] flex-col items-center justify-center gap-6 overflow-hidden px-4 py-8 text-center sm:gap-8 lg:min-h-[500px]",
        MEDIA_TEXT,
        props.className,
      )}
      data-variant="media"
    >
      <MediaImage
        src={props.image.src}
        alt={props.image.alt ?? ""}
        priority={props.priority}
        sizes="100vw"
        className="absolute inset-0 -z-20 size-full"
        imgClassName="object-cover"
      />
      <div aria-hidden className={cn("absolute inset-0 -z-10 backdrop-blur-[4px]", MEDIA_SCRIM)} />
      {content.breadcrumb ? (
        <div className="font-body text-xs leading-5">{content.breadcrumb}</div>
      ) : null}
      {eyebrow ? <p className="max-w-[570px] font-label text-sm leading-5">{eyebrow}</p> : null}
      <h1 className="max-w-[800px] text-balance font-headline text-[length:var(--text-display-lg)] font-semibold leading-[1.2]">
        {title}
      </h1>
      {subtitle ? (
        <p className="max-w-[600px] font-body text-base leading-6 sm:text-xl sm:leading-7">
          {subtitle}
        </p>
      ) : null}
      {lines.length > 0 ? (
        <div className="flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 sm:text-base">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {chip ? <TitleChip chip={chip} onMedia /> : null}
      {actions}
    </header>
  );
}

/**
 * The one page title of the LAX family, in three looks: `plain` (centred, or `align="start"` for
 * data pages), `photo` and `object`. A server component: the only client part is the picture,
 * which also releases the hero signal and the credit when it cannot load. A picture look with no
 * picture renders the plain title.
 */
export function MarketingPageTitle(props: MarketingPageTitleProps) {
  const {
    title,
    breadcrumb,
    eyebrow,
    subtitle,
    chip,
    meta,
    actions,
    density = "standard",
    className,
  } = props;
  const content: MarketingPageTitleContent = {
    title,
    breadcrumb,
    eyebrow,
    subtitle,
    chip,
    meta,
    actions,
  };

  switch (props.variant) {
    case "media":
      return <MediaTitle props={props} content={content} />;
    case "photo":
      return props.image.src.trim() ? (
        <PhotoTitle props={props} content={content} />
      ) : (
        <PlainTitle content={content} density={density} className={className} />
      );
    case "object":
      return props.image.src.trim() ? (
        <ObjectTitle props={props} content={content} />
      ) : (
        <PlainTitle content={content} density={density} className={className} />
      );
    default:
      return (
        <PlainTitle
          content={content}
          density={density}
          align={props.align ?? "center"}
          className={className}
        />
      );
  }
}
