import { LegalPage, LegalUL } from "@/components/marketing/legal-page";
import { PolicyHubLayout } from "@/components/marketing/policy-hub-layout";
import { legalPolicyRoutes, policyRouteLabel } from "@/components/marketing/policy-routes";
import { SITE_SEO_NAME, legalOperatorSentence } from "@/lib/brand";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { policyHubPageJsonLd } from "@/lib/seo/jsonld";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { FOOTER_LEGAL } from "@auction/marketing-ui/footer-legal-column";
import type { Metadata } from "next";
import Link from "next/link";

const policyIndex = legalPolicyRoutes.map((route) => ({
  href: route.href,
  label: policyRouteLabel(route),
}));

export const metadata: Metadata = metadataForStatic({
  title: FOOTER_LEGAL.index,
  description: `Conditions of business, privacy notice, shipping & logistics, and key policies for ${SITE_SEO_NAME}.`,
  path: "/legal",
});

export default function LegalHubPage() {
  return (
    <PolicyHubLayout>
      <script type="application/ld+json" suppressHydrationWarning>
        {policyHubPageJsonLd({
          path: "/legal",
          breadcrumbName: FOOTER_LEGAL.index,
          pageName: FOOTER_LEGAL.index,
          description: `Conditions of business, privacy notice, shipping & logistics, and key policies for ${SITE_SEO_NAME}.`,
        })}
      </script>
      <LegalPage
        title={FOOTER_LEGAL.index}
        lastUpdated="21 April 2026"
        kicker={null}
        dividerUnderDate
        embedded
      >
        <p>Key policies for collectors using LAX Bid. {legalOperatorSentence("bid")}</p>
        <LegalUL>
          {policyIndex.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className={MARKETING_PROSE_LINK}>
                {item.label}
              </Link>
            </li>
          ))}
        </LegalUL>
      </LegalPage>
    </PolicyHubLayout>
  );
}
