import { BID_COOKIE_PREFERENCES_HREF } from "@/components/layout/cookie-preferences-href";
import { CookiePreferencesLink } from "@/components/marketing/consent/cookie-preferences-link";
import { productCopyrightLine } from "@/lib/brand";
import { BID_DOCUMENT_NAMES } from "@/lib/legal/bid-document-names";
import {
  MarketingCompactFooter,
  type MarketingCompactFooterProps,
} from "@auction/marketing-ui/marketing-compact-footer";
import type { MarketingFooterLink } from "@auction/marketing-ui/marketing-footer";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

const BID_COMPACT_FOOTER_LINKS: readonly MarketingFooterLink[] = [
  { href: "/privacy", label: BID_DOCUMENT_NAMES.privacy },
  { href: "/terms", label: BID_DOCUMENT_NAMES.terms },
  { href: BID_COOKIE_PREFERENCES_HREF, label: "Cookie settings" },
  { href: "/faq", label: "Help" },
];

const renderLink: NonNullable<MarketingCompactFooterProps["renderLink"]> = (link, className) =>
  link.href === BID_COOKIE_PREFERENCES_HREF ? (
    <CookiePreferencesLink className={cn(className, "lax-text-button")} />
  ) : (
    <Link href={link.href} className={className}>
      {link.label}
    </Link>
  );

/**
 * The footer for lax bid's signed-in workspace and task pages, which have no room for the full
 * one: who runs lax bid, then its legal documents, cookie settings and help. The public pages keep
 * the full footer.
 */
export function BidCompactFooter() {
  return (
    <MarketingCompactFooter
      copyright={productCopyrightLine("bid")}
      links={BID_COMPACT_FOOTER_LINKS}
      renderLink={renderLink}
    />
  );
}
