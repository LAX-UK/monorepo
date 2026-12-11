import { cn } from "@auction/ui";
import type { CSSProperties, ReactNode } from "react";
import { MediaTitle } from "./page-title/media-title.js";
import { PlainTitle } from "./page-title/plain-title.js";
import type { MarketingPageTitleChip } from "./page-title/title-chip.js";
import { type MarketingPageTitleCredit, TitleCredit } from "./page-title/title-credit.js";
import {
  OBJECT_FRAME,
  PHOTO_FRAME,
  PHOTO_SCRIM,
  TITLE_LOOKS,
  type TitleAlign,
  UNDER_HEADER,
} from "./page-title/title-look.js";
import { TitlePicture } from "./page-title/title-picture.js";
import { TitleText } from "./page-title/title-text.js";

export type { MarketingPageTitleChip } from "./page-title/title-chip.js";
export type { MarketingPageTitleCredit } from "./page-title/title-credit.js";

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
   * band's colour; give kit buttons `TITLE_ACTION_CLASS` (from `@auction/marketing-ui/page-title/title-action-class`) so they read on every look.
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
      return (
        <MediaTitle
          image={props.image}
          priority={props.priority}
          content={content}
          className={className}
        />
      );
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
