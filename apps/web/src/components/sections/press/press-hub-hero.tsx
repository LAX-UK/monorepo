import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { SITE_NAME, SITE_PRESS_EMAIL } from "@/lib/brand";
import { FOCUS_RING, MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { type PressHubStats, formatPressHubStatsLabel } from "@/lib/marketing/press-hub-stats";
import { LONDON_TIME_ZONE, formatDate } from "@auction/datetime";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { cn } from "@auction/ui/lib/utils";
import { Rss } from "lucide-react";
import Link from "next/link";

const DESCRIPTION =
  "Curated press coverage, auction-day photography, and media resources for journalists covering";

type Props = {
  lastUpdated?: Date | null;
  stats?: PressHubStats | undefined;
};

/** The press centre's title: the shared plain title, with the press desk's lines under it. */
export function PressHubHero({ lastUpdated, stats }: Props) {
  const statsLabel = stats ? formatPressHubStatsLabel(stats) : null;
  const meta = [
    "We respond within two business hours, Monday–Friday 09:00–18:00 GMT.",
    ...(lastUpdated != null ? [`Last updated ${formatDate(lastUpdated, LONDON_TIME_ZONE)}`] : []),
  ];

  return (
    <InfoPageTitle
      title="Press centre"
      eyebrow="Press & media"
      subtitle={`${DESCRIPTION} ${SITE_NAME}.${statsLabel ? ` ${statsLabel}` : ""}`}
      meta={meta}
      trail={[
        { label: "Home", href: "/" },
        { label: "Press", current: true },
      ]}
      actions={
        <div className="flex flex-col items-center gap-3">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 font-body text-sm">
            <a href={`mailto:${SITE_PRESS_EMAIL}`} className={MARKETING_PROSE_LINK}>
              {SITE_PRESS_EMAIL}
            </a>
            <Link href="/contact?intent=press" className={MARKETING_PROSE_LINK}>
              Contact form
            </Link>
            <Link
              href="/press/feed.xml"
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 font-label text-xs text-secondary hover:underline",
                FOCUS_RING,
              )}
            >
              <Rss className="size-3.5 shrink-0" aria-hidden />
              RSS feed
            </Link>
          </div>
          <nav
            aria-label="Press page sections"
            className="flex flex-wrap justify-center gap-1.5 md:gap-2"
          >
            <ButtonLink Link={Link} variant="ghost" href="#press-coverage">
              Coverage
            </ButtonLink>
            <ButtonLink Link={Link} variant="ghost" href="#press-day-media">
              Photos
            </ButtonLink>
            <ButtonLink Link={Link} variant="ghost" href="#press-media-kit">
              Media kit
            </ButtonLink>
          </nav>
        </div>
      }
    />
  );
}
