import { BID_COOKIE_PREFERENCES_HREF } from "@/components/layout/cookie-preferences-href";
import { FooterNavLink } from "@/components/layout/footer-nav-link";
import { CookiePreferencesLink } from "@/components/marketing/consent/cookie-preferences-link";
import type { MarketingFooterLink } from "@auction/marketing-ui/marketing-footer";
import { MARKETING_FOOTER_LINK_CLASS } from "@auction/marketing-ui/marketing-footer-link";
import { cn } from "@auction/ui/lib/utils";

/**
 * One footer link: the cookie settings button, an external address as a plain anchor, anything
 * else as a link that marks the page the visitor is on. Draws the same on the server and in the
 * browser, so a column can be built in either.
 */
export function FooterLink({ link }: { link: MarketingFooterLink }) {
  if (link.href === BID_COOKIE_PREFERENCES_HREF) {
    return (
      <CookiePreferencesLink
        className={cn(
          MARKETING_FOOTER_LINK_CLASS,
          "min-h-0 pointer-coarse:min-h-11 hover:text-lax-footer-fg/90",
        )}
      />
    );
  }
  if (link.href.startsWith("http://") || link.href.startsWith("https://")) {
    return (
      <a href={link.href} className={MARKETING_FOOTER_LINK_CLASS} rel="noopener noreferrer">
        {link.label}
      </a>
    );
  }
  return (
    <FooterNavLink href={link.href} label={link.label} className={MARKETING_FOOTER_LINK_CLASS} />
  );
}
