import { LegalH2, LegalPage, LegalUL } from "@/components/marketing/legal-page";
import { PolicyHubLayout } from "@/components/marketing/policy-hub-layout";
import { SITE_NAME } from "@/lib/brand";
import { BID_DOCUMENT_TITLES } from "@/lib/legal/bid-document-names";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { policyHubPageJsonLd } from "@/lib/seo/jsonld";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = metadataForStatic({
  title: BID_DOCUMENT_TITLES.cookies,
  description: `How ${SITE_NAME} uses cookies, Google Tag Manager, Google Analytics, Meta and Google Ads with consent controls.`,
  path: "/cookies",
});

const toc = [
  { id: "overview", label: "Overview" },
  { id: "categories", label: "Categories" },
  { id: "first-party-cookies", label: "First-party cookies" },
  { id: "third-parties", label: "Third parties" },
  { id: "manage", label: "Manage preferences" },
] as const;

export default function CookiesPage() {
  return (
    <PolicyHubLayout>
      <script type="application/ld+json" suppressHydrationWarning>
        {policyHubPageJsonLd({
          path: "/cookies",
          breadcrumbName: BID_DOCUMENT_TITLES.cookies,
          pageName: BID_DOCUMENT_TITLES.cookies,
          description: `How ${SITE_NAME} uses cookies, Google Tag Manager, and Google Analytics with consent controls.`,
        })}
      </script>
      <LegalPage
        title={BID_DOCUMENT_TITLES.cookies}
        toc={[...toc]}
        lastUpdated="22 December 2026"
        kicker={null}
        dividerUnderDate
        embedded
      >
        <LegalH2 id="overview" className="scroll-mt-28">
          Overview
        </LegalH2>
        <p>
          This policy explains how {SITE_NAME} uses cookies and similar technologies, what
          categories we use, and how you can control optional cookies. It should be read together
          with our{" "}
          <Link href="/privacy" className={MARKETING_PROSE_LINK}>
            Privacy notice
          </Link>
          .
        </p>

        <LegalH2 id="categories" className="scroll-mt-28">
          Cookie categories
        </LegalH2>
        <p>We group cookies into the following categories:</p>
        <LegalUL>
          <li>
            <strong>Strictly necessary</strong> — required to operate the service (for example
            security, load balancing, sign-in session, and fraud prevention). These do not require
            consent and cannot be turned off in our cookie banner.
          </li>
          <li>
            <strong>Analytics</strong> — helps us understand how the site is used. When you allow
            this category, we may load <strong>Google Tag Manager (GTM)</strong> and measurement
            tags such as <strong>Google Analytics 4</strong> (for example property id{" "}
            <code>G-GDG4D2YELR</code> as configured in our GTM container). These tools may set their
            own cookies or storage on your device.
          </li>
          <li>
            <strong>Marketing</strong> — lets us show our adverts on other sites and see which ones
            work, using <strong>Meta</strong> (Facebook and Instagram) and{" "}
            <strong>Google Ads</strong> tags in the same container. You can allow Marketing without
            allowing Analytics, and the other way round. It is off unless you choose to allow it.
          </li>
        </LegalUL>
        <p>
          With marketing consent, we may set the first-party <code>_lax_attr</code> cookie for up to
          90 days. It stores a versioned first-touch and last-touch campaign snapshot (such as UTM
          campaign fields and advertising click identifiers) so authenticated server-side conversion
          events can be measured. Withdrawing marketing consent removes the cookie and requests
          deletion of the linked server snapshot.
        </p>

        <LegalH2 id="first-party-cookies" className="scroll-mt-28">
          First-party cookies we set
        </LegalH2>
        <p>
          The table below lists cookies set by {SITE_NAME} code (not third-party tags loaded via
          GTM). Session cookies used for sign-in are issued by our authentication service and are
          covered under strictly necessary cookies above.
        </p>
        <div className="my-6 overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="py-2 pr-4 font-semibold">Name</th>
                <th className="py-2 pr-4 font-semibold">Purpose</th>
                <th className="py-2 font-semibold">Duration</th>
              </tr>
            </thead>
            <tbody className="align-top text-secondary">
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_consent</td>
                <td className="py-2 pr-4">Stores your analytics and marketing cookie choices.</td>
                <td className="py-2">180 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">_lax_attr</td>
                <td className="py-2 pr-4">
                  First/last campaign attribution used for server-side conversion measurement. Set
                  only with marketing consent.
                </td>
                <td className="py-2">90 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_theme</td>
                <td className="py-2 pr-4">Remembers light, dark, or system colour scheme.</td>
                <td className="py-2">365 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_tz</td>
                <td className="py-2 pr-4">
                  Remembers your time zone, so sale times can also show in your own time.
                </td>
                <td className="py-2">365 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_client_workspace</td>
                <td className="py-2 pr-4">
                  Remembers whether you are in the buying or selling dashboard workspace.
                </td>
                <td className="py-2">365 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_view_*</td>
                <td className="py-2 pr-4">Per-route catalogue layout preference.</td>
                <td className="py-2">60 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_palette_recents</td>
                <td className="py-2 pr-4">Recent pages in the staff command palette.</td>
                <td className="py-2">90 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_palette_pinned</td>
                <td className="py-2 pr-4">Pinned pages in the staff command palette.</td>
                <td className="py-2">90 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">lax_dashboard_density</td>
                <td className="py-2 pr-4">Dashboard density preference.</td>
                <td className="py-2">365 days</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 font-mono text-xs text-primary">__Host-lax_device</td>
                <td className="py-2 pr-4">
                  Strictly necessary, for your account&apos;s security. Set only by the lax sign-in
                  service, on its own address. It lets signing in again on the same browser replace
                  that browser&apos;s sign-in instead of adding another device to your list, and it
                  decides whether we email you about a sign-in from a new browser. It is never sent
                  to our products, analytics or other sites.
                </td>
                <td className="py-2">
                  400 days, renewed when you sign in or open a page of the sign-in service
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p>When you allow Marketing, Meta and Google Ads may set these cookies on your device:</p>
        <div className="my-6 overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="py-2 pr-4 font-semibold">Name</th>
                <th className="py-2 pr-4 font-semibold">Set by and purpose</th>
                <th className="py-2 font-semibold">Duration</th>
              </tr>
            </thead>
            <tbody className="align-top text-secondary">
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">_fbp</td>
                <td className="py-2 pr-4">
                  Meta. Identifies the browser so Meta can measure our adverts.
                </td>
                <td className="py-2">90 days</td>
              </tr>
              <tr className="border-b border-border/60">
                <td className="py-2 pr-4 font-mono text-xs text-primary">_fbc</td>
                <td className="py-2 pr-4">
                  Meta. Records that you arrived from a Meta advert, so we can see which adverts
                  work.
                </td>
                <td className="py-2">90 days</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 font-mono text-xs text-primary">_gcl_au</td>
                <td className="py-2 pr-4">
                  Google Ads. Records that you arrived from a Google advert, so we can measure
                  results.
                </td>
                <td className="py-2">90 days</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          Turning Marketing off removes these cookies and the <code>_lax_attr</code> cookie, and
          reloads the page.
        </p>

        <LegalH2 id="third-parties" className="scroll-mt-28">
          Third-party technologies
        </LegalH2>
        <p>
          When you consent to analytics or marketing, your browser may connect to Google domains
          (including <code>googletagmanager.com</code> and Google Analytics endpoints) and our
          first-party tagging server at <code>https://gtm.lax.bid</code>, subject to Google&apos;s
          terms and privacy policy. When you consent to marketing, your browser also connects to
          Meta (<code>connect.facebook.net</code> and <code>www.facebook.com</code>) and to Google
          Ads, subject to Meta&apos;s and Google&apos;s terms and privacy policies. We use{" "}
          <strong>Google Consent Mode</strong> so that optional tags respect your choices before
          they run.
        </p>

        <LegalH2 id="manage" className="scroll-mt-28">
          Manage your preferences
        </LegalH2>
        <p>
          You can accept optional cookies using the banner when you first visit, or open{" "}
          <strong>Cookie settings</strong> from the site footer at any time. In the banner and in
          the settings you can choose <strong>Accept all</strong> or <strong>Reject all</strong>, or
          open <strong>Settings</strong> to turn categories on or off and{" "}
          <strong>Save choices</strong> (optional categories start off). You can also clear cookies
          through your browser settings.
        </p>
      </LegalPage>
    </PolicyHubLayout>
  );
}
