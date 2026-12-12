import { BuyFeesSection } from "@/components/marketing/buy-fees-section";
import { BuyJourneySection } from "@/components/marketing/buy-journey-section";
import { BidGalleryTeamBand } from "@/components/marketing/info/bid-gallery-team-band";
import { InfoPage } from "@/components/marketing/info/info-page";
import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { InfoSection } from "@/components/marketing/info/info-section";
import { MarketingPromoCta } from "@/components/marketing/marketing-promo-cta";
import { buildHostedLoginStartHref } from "@/lib/auth/hosted-login-start-href";
import { SITE_SEO_NAME } from "@/lib/brand";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { ButtonLink } from "@auction/ui/lax/button-link";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForStatic({
  title: "Buying at LAX Bid",
  description: `How to buy at ${SITE_SEO_NAME}: browse auctions, register, verify your identity, bid, settle payment, and arrange shipping or collection.`,
  path: "/buy",
});

export default function BuyPage() {
  const jsonLdText = jsonLdScript(
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Buying at LAX Bid", path: "/buy" },
    ]),
  );

  return (
    <InfoPage
      title={
        <InfoPageTitle
          title="How to buy"
          trail={[
            { label: "Home", href: "/" },
            { label: "How to buy", current: true },
          ]}
        />
      }
    >
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>

      <InfoSection title="How buying works" id="steps" layout="wide">
        <BuyJourneySection />
      </InfoSection>

      <BuyFeesSection />

      <BidGalleryTeamBand
        eyebrow="Questions before you bid?"
        title="Client services"
        body="Help with registration, verification, bidding or payment. Our team will guide you through each step."
        actions={
          <>
            <ButtonLink Link={Link} variant="primary" href="/contact">
              Contact us
            </ButtonLink>
            <ButtonLink Link={Link} variant="secondary" href="/faq">
              View FAQ
            </ButtonLink>
          </>
        }
      />

      <MarketingPromoCta
        title="Ready to bid?"
        description="Create an account to register and start bidding, or browse upcoming auctions."
        actions={
          <>
            <ButtonLink variant="primary" href={buildHostedLoginStartHref({ intent: "signup" })}>
              Create account
            </ButtonLink>
            <ButtonLink Link={Link} variant="secondary" href="/sales">
              Browse auctions
            </ButtonLink>
          </>
        }
      />
    </InfoPage>
  );
}
