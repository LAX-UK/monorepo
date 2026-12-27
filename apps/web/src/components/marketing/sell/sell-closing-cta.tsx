import { MarketingPromoCta } from "@/components/marketing/marketing-promo-cta";
import { SellCtaLink } from "@/components/marketing/sell-cta-link";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { SPECIALIST_RESPONSE_PROMISE } from "@/lib/marketing/sell-flow-copy";
import { SELL_START_LABEL, sellContactHref, sellIntakeHref } from "@/lib/marketing/sell-intake";
import { SELL_TALK_LABEL } from "@/lib/marketing/sell-landing";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";
import type { ReactNode } from "react";

type Props = {
  /** Category to choose in the form; the page of a department passes its own. */
  categorySlug?: string;
  /** Kind of enquiry for "Talk to a specialist". */
  contactType?: Parameters<typeof sellContactHref>[0];
  /** Analytics source of the "Start a submission" link. */
  source: string;
  /** A line under the buttons, such as the link to private sales. */
  footnote?: ReactNode;
  className?: string;
};

/** The closing call to action of the selling pages: the form first, a conversation second. */
export function SellClosingCta({ categorySlug, contactType, source, footnote, className }: Props) {
  return (
    <div className={className}>
      <MarketingPromoCta
        as="div"
        title="Ready to sell?"
        description={`Send us a work and a specialist will value it for free. ${SPECIALIST_RESPONSE_PROMISE}`}
        actions={
          <>
            <ButtonLink
              href={sellIntakeHref(categorySlug ? { categorySlug } : undefined)}
              Link={SellCtaLink}
              {...{ source }}
              variant="primary"
              size="lg"
              className="max-md:w-full"
            >
              {SELL_START_LABEL}
            </ButtonLink>
            <ButtonLink
              href={sellContactHref(contactType)}
              Link={Link}
              variant="secondary"
              size="lg"
              className="max-md:w-full"
            >
              {SELL_TALK_LABEL}
            </ButtonLink>
          </>
        }
      />
      {footnote ? (
        <p className="mt-6 font-body text-sm text-on-surface-variant">{footnote}</p>
      ) : null}
    </div>
  );
}

/** "Prefer to sell without an auction?" pointer to private sales. */
export function SellPrivateSalesNote() {
  return (
    <>
      Prefer not to sell at auction?{" "}
      <Link href="/sell/private-sales" className={MARKETING_PROSE_LINK}>
        Sell a work privately
      </Link>
      .
    </>
  );
}
