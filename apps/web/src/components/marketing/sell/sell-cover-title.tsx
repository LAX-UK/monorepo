import {
  MARKETING_HUB_BREADCRUMB_CLASS,
  MarketingBreadcrumb,
  type MarketingBreadcrumbItem,
} from "@/components/marketing/marketing-breadcrumb";
import { SellCtaLink } from "@/components/marketing/sell-cta-link";
import { SellHeroSignal } from "@/components/marketing/sell/sell-hero-signal";
import { SELL_A_WORK_LABEL } from "@/lib/marketing/sell-flow-copy";
import { sellContactHref, sellIntakeHref } from "@/lib/marketing/sell-intake";
import { SELL_TALK_LABEL } from "@/lib/marketing/sell-landing";
import type { CoverTitleView } from "@/lib/sell-pages/sell-cover";
import { MarketingPageTitle } from "@auction/marketing-ui/marketing-page-title";
import { TITLE_ACTION_CLASS } from "@auction/marketing-ui/page-title/title-action-class";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

type Props = {
  title: string;
  lead: string;
  /** The page's place under Home; the last item is the page itself. */
  trail: readonly MarketingBreadcrumbItem[];
  cover: CoverTitleView;
  /** Category the form opens with. */
  categorySlug?: string | undefined;
  /** Kind of enquiry "Talk to a specialist" opens. */
  contactType?: Parameters<typeof sellContactHref>[0] | undefined;
  /** Analytics source of the "Sell a work" link. */
  source: string;
  /** Facts under the lead, such as the next consignment deadline. */
  meta?: readonly string[] | undefined;
};

/** Over a photo the trail takes the cover's ink, so it reads on the picture and not as grey. */
const BREADCRUMB_ON_COVER =
  "text-inherit [&_a:hover]:text-inherit [&_a:hover]:underline [&_li>span]:text-inherit";

/**
 * The promise of every selling page: the shared page title on the page's cover, the trail, and
 * the one main action ("Sell a work") beside a quieter "Talk to a specialist". A page with no
 * cover, or a cover that cannot load, shows the plain title with the same words and actions.
 */
export function SellCoverTitle({
  title,
  lead,
  trail,
  cover,
  categorySlug,
  contactType,
  source,
  meta,
}: Props) {
  const breadcrumb = (
    <MarketingBreadcrumb
      items={trail}
      className={cn(MARKETING_HUB_BREADCRUMB_CLASS, cover.look === "photo" && BREADCRUMB_ON_COVER)}
    />
  );
  const actions = (
    <>
      <SellCtaLink
        href={sellIntakeHref(categorySlug ? { categorySlug } : undefined)}
        source={source}
        className={cn(
          buttonVariants({ variant: "primary", size: "lg" }),
          TITLE_ACTION_CLASS.primary,
          "max-md:w-full",
        )}
      >
        {SELL_A_WORK_LABEL}
      </SellCtaLink>
      <Link
        href={sellContactHref(contactType)}
        className={cn(
          buttonVariants({ variant: "secondary", size: "lg" }),
          TITLE_ACTION_CLASS.outline,
          "max-md:w-full",
        )}
      >
        {SELL_TALK_LABEL}
      </Link>
    </>
  );
  const content = { title, subtitle: lead, breadcrumb, actions, meta };

  if (cover.look === "photo") {
    return (
      <MarketingPageTitle
        {...content}
        variant="photo"
        image={{ src: cover.src, alt: cover.alt }}
        {...(cover.credit ? { credit: cover.credit } : {})}
        priority
        underHeader
        heroSignal={<SellHeroSignal />}
      />
    );
  }
  if (cover.look === "object") {
    return (
      <MarketingPageTitle
        {...content}
        variant="object"
        image={{ src: cover.src, alt: cover.alt }}
        {...(cover.credit ? { credit: cover.credit } : {})}
        priority
      />
    );
  }
  return <MarketingPageTitle {...content} density="compact" />;
}
