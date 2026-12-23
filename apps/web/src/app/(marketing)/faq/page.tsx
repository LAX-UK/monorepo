import { faqGroups, faqItems } from "@/components/marketing/faq/faq-data";
import { FaqFlatList } from "@/components/marketing/faq/faq-flat-list";
import { InfoPage } from "@/components/marketing/info/info-page";
import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { SITE_SEO_NAME } from "@/lib/brand";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, faqPageJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { ButtonLink } from "@auction/ui/lax/button-link";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForStatic({
  title: "Frequently asked questions",
  description: `Frequently asked questions about buying, selling, accounts, and support on ${SITE_SEO_NAME}.`,
  path: "/faq",
});

export default function FaqPage() {
  const jsonLdText = jsonLdScript(
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "FAQ", path: "/faq" },
    ]),
    faqPageJsonLd(faqItems.map((item) => ({ question: item.title, answer: item.body }))),
  );
  return (
    <InfoPage
      title={
        <InfoPageTitle
          title="Frequently asked questions"
          trail={[
            { label: "Home", href: "/" },
            { label: "FAQ", current: true },
          ]}
          actions={
            <nav aria-label="Question groups" className="flex flex-wrap justify-center gap-2">
              {faqGroups.map((group) => (
                <ButtonLink
                  key={group.id}
                  Link={Link}
                  variant="ghost"
                  href={`#faq-group-${group.id}`}
                >
                  {group.title}
                </ButtonLink>
              ))}
            </nav>
          }
        />
      }
    >
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>
      <FaqFlatList groups={faqGroups} />
    </InfoPage>
  );
}
