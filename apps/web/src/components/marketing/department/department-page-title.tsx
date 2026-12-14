import { BidHeroSignal } from "@/components/layout/bid-hero-signal";
import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import type { ResolvedPageCover } from "@auction/domain";
import { MarketingPageTitle } from "@auction/marketing-ui/marketing-page-title";
import type { ReactNode } from "react";

/**
 * When the cover picture cannot load, the band becomes the plain title but the picture looks keep
 * a 240px/300px minimum, which left a blank band under a short title. A department's fallback is
 * the compact plain title, so the minimum is dropped.
 */
const FAILED_PICTURE_NO_MIN_HEIGHT =
  "has-[[data-title-picture-failed]]:min-h-0 lg:has-[[data-title-picture-failed]]:min-h-0";

type Props = {
  title: string;
  subtitle?: string | null;
  breadcrumb: ReactNode;
  cover: ResolvedPageCover;
};

/**
 * A department's title over its cover: a photo band (the header sits over it) for flat art, the
 * whole object on the mat for the rest, or a plain title when there is no picture to show.
 */
export function DepartmentPageTitle({ title, subtitle, breadcrumb, cover }: Props) {
  const words = { title, breadcrumb, subtitle, density: "compact" as const };
  const failedFallback = { className: FAILED_PICTURE_NO_MIN_HEIGHT };
  const src = cover.look === "plain" ? null : resolveMediaSrc(cover.image.key);
  if (cover.look === "plain" || !src) return <MarketingPageTitle {...words} />;

  const credit = cover.credit ?? undefined;
  if (cover.look === "photo") {
    return (
      <MarketingPageTitle
        {...words}
        variant="photo"
        image={{ src, alt: cover.alt ?? "" }}
        heroSignal={<BidHeroSignal />}
        underHeader
        priority
        {...failedFallback}
        {...(credit ? { credit } : {})}
      />
    );
  }
  return (
    <MarketingPageTitle
      {...words}
      variant="object"
      image={{ src, alt: cover.alt ?? "" }}
      priority
      {...failedFallback}
      {...(credit ? { credit } : {})}
    />
  );
}
