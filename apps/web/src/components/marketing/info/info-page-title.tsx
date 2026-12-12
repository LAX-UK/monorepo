import { BidHeroSignal } from "@/components/layout/bid-hero-signal";
import {
  MARKETING_HUB_BREADCRUMB_CLASS,
  MarketingBreadcrumb,
  type MarketingBreadcrumbItem,
} from "@/components/marketing/marketing-breadcrumb";
import { PLAIN_COVER, type PageTitleCover } from "@/lib/page-covers/page-title-cover";
import { MarketingPageTitle } from "@auction/marketing-ui/marketing-page-title";
import type { ReactNode } from "react";

/**
 * On a picture the trail takes the band's colour (white over a photo, ink on the paper mat, and
 * ink again if the picture cannot load), so the trail's own greys are switched off.
 */
const ON_PICTURE_TRAIL = `${MARKETING_HUB_BREADCRUMB_CLASS} [&_a]:!text-inherit [&_span]:!text-inherit [&_a]:underline-offset-2 [&_a:hover]:underline`;

type Props = {
  title: string;
  /** Where the page sits, e.g. Home / About. */
  trail: readonly MarketingBreadcrumbItem[];
  subtitle?: string;
  eyebrow?: string;
  /** A staff-picked cover; without one (or with a plain one) the title is plain and centred. */
  cover?: PageTitleCover;
  /** Facts under the title, one line each. */
  meta?: readonly string[];
  /** Controls under the text. */
  actions?: ReactNode;
  /** Trims the plain title's air for short pages. */
  density?: "standard" | "compact";
};

/**
 * The one title of Bid's information pages: the shared page title, plain and centred, or over a
 * cover picture where staff chose one (About, Private sales). A server component; the picture is
 * the shared title's only client part.
 */
export function InfoPageTitle({
  title,
  trail,
  subtitle,
  eyebrow,
  cover = PLAIN_COVER,
  meta,
  actions,
  density,
}: Props) {
  const common = {
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(eyebrow ? { eyebrow } : {}),
    ...(meta ? { meta } : {}),
    ...(actions ? { actions } : {}),
    ...(density ? { density } : {}),
  };
  const onPicture = cover.look !== "plain";
  const breadcrumb = (
    <MarketingBreadcrumb
      items={trail}
      className={onPicture ? ON_PICTURE_TRAIL : MARKETING_HUB_BREADCRUMB_CLASS}
    />
  );

  if (cover.look === "photo") {
    return (
      <MarketingPageTitle
        {...common}
        breadcrumb={breadcrumb}
        variant="photo"
        image={{ src: cover.src, alt: cover.alt }}
        {...(cover.credit ? { credit: cover.credit } : {})}
        heroSignal={<BidHeroSignal />}
        underHeader
        priority
      />
    );
  }
  if (cover.look === "object") {
    return (
      <MarketingPageTitle
        {...common}
        breadcrumb={breadcrumb}
        variant="object"
        image={{ src: cover.src, alt: cover.alt }}
        {...(cover.credit ? { credit: cover.credit } : {})}
        priority
      />
    );
  }
  return <MarketingPageTitle {...common} breadcrumb={breadcrumb} />;
}
