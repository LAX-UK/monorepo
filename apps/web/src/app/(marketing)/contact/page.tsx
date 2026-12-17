import { ContactForm } from "@/components/marketing/contact-form";
import { BidGalleryTeamBand } from "@/components/marketing/info/bid-gallery-team-band";
import { InfoPage } from "@/components/marketing/info/info-page";
import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { InfoSection } from "@/components/marketing/info/info-section";
import { SITE_PRESS_EMAIL, SITE_SEO_NAME, SITE_SUPPORT_EMAIL, legalEntityFor } from "@/lib/brand";
import type { AboutLot } from "@/lib/contact/contact-dispatcher";
import { httpContactDispatcher } from "@/lib/contact/http-contact-dispatcher.server";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript, localBusinessJsonLd } from "@/lib/seo/structured-data";
import { EmailLink } from "@auction/marketing-ui/email-text";
import { ButtonLink } from "@auction/ui/lax/button-link";
import type { Metadata } from "next";
import Link from "next/link";

const LOT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** lax bid's operator: the registered office named on this page. */
const BID_OPERATOR = legalEntityFor("bid");

export const metadata: Metadata = metadataForStatic({
  title: "Contact",
  description: `Contact ${SITE_SEO_NAME} for bidding, consignments, platform support, press, and media.`,
  path: "/contact",
});

/**
 * The lot a contact link names, loaded on the server. A lot the lot page does not offer Enquire
 * for, an unknown id and a failed lookup all give null, so the page is the plain contact form and
 * says nothing about why.
 */
async function aboutLot(raw: string | undefined): Promise<AboutLot | null> {
  if (!raw || !LOT_ID.test(raw)) return null;
  return httpContactDispatcher.enquirableLot(raw);
}

export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ intent?: string; type?: string; sale?: string; lot?: string }>;
}) {
  const sp = await searchParams;
  const about = await aboutLot(sp.lot);
  const crumbs = breadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Contact", path: "/contact" },
  ]);
  const jsonLdText = jsonLdScript(crumbs, localBusinessJsonLd());

  return (
    <InfoPage
      title={
        <InfoPageTitle
          title="Contact"
          density="compact"
          trail={[
            { label: "Home", href: "/" },
            { label: "Contact", current: true },
          ]}
        />
      }
    >
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>

      <BidGalleryTeamBand
        eyebrow="Client services"
        title="Talk to our team"
        body="For all enquiries relating to bidding, consignments, or general platform support, please contact our team directly."
        actions={
          <ButtonLink Link={Link} variant="primary" href="#message">
            Send an enquiry
          </ButtonLink>
        }
      />

      <InfoSection title="Enquiries" id="message">
        <p>
          For buying, selling, shipping, or press-related enquiries, please use the contact form
          below. All submissions are reviewed and directed to the appropriate department. Our team
          will respond in due course with the relevant information or next steps.
        </p>
        <ContactForm
          intent={sp.intent ?? null}
          sellType={sp.type ?? null}
          sale={sp.sale ?? null}
          lot={about}
        />
      </InfoSection>

      <InfoSection title="More ways to reach us">
        <p>
          Platform support, account queries or technical help:{" "}
          <EmailLink address={SITE_SUPPORT_EMAIL} className={MARKETING_PROSE_LINK} />. Our team is
          available on a continuous basis.
        </p>
        <p>
          Press enquiries, editorial features or partnership discussions:{" "}
          <EmailLink address={SITE_PRESS_EMAIL} className={MARKETING_PROSE_LINK} />.
        </p>
        <p>
          For bidding support during a live sale, signed-in collectors can reach us through{" "}
          <Link href="/notifications" className={MARKETING_PROSE_LINK}>
            Notifications
          </Link>
          . See also{" "}
          <Link href="/shipping" className={MARKETING_PROSE_LINK}>
            Shipping &amp; logistics
          </Link>{" "}
          and{" "}
          <Link href="/faq" className={MARKETING_PROSE_LINK}>
            FAQ
          </Link>
          .
        </p>
        <address className="not-italic">
          Registered office: {BID_OPERATOR.name}, {BID_OPERATOR.registeredAddress.inline}.
        </address>
      </InfoSection>
    </InfoPage>
  );
}
