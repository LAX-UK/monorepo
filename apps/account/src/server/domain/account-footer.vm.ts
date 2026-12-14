import type { SupportLinksVm } from "@/server/domain/account-links";
import type { LaxFamilyLinkVm } from "@auction/lax-ecosystem";
import {
  COOKIE_SETTINGS_HASH,
  type MarketingFooterColumn,
  buildFooterLegalColumn,
} from "@auction/marketing-ui";

/**
 * The columns of lax account's footer, in the order every lax footer uses: the other products,
 * help, then the legal links. Account is not listed among the products, since the person is on it.
 * Help and legal links are left out where the policies' home is not configured.
 */
export function buildAccountFooterColumns(
  products: readonly LaxFamilyLinkVm[],
  support: SupportLinksVm | null,
): MarketingFooterColumn[] {
  const columns: MarketingFooterColumn[] = [];

  const otherProducts = products
    .filter((product) => !product.current)
    .map(({ label, href }) => ({ label, href }));
  if (otherProducts.length > 0) {
    columns.push({ id: "lax-products", title: "lax products", links: otherProducts });
  }

  if (support) {
    columns.push({
      id: "help",
      title: "Help",
      links: [
        { label: "Help centre", href: support.helpCentre },
        { label: "Contact us", href: support.contact },
      ],
    });
    // Account's policies are lax bid's documents. Account sets no optional cookies; the
    // settings link opens the shared dialog that says so.
    const legal = buildFooterLegalColumn("bid", {
      index: support.legalIndex,
      terms: support.terms,
      privacy: support.privacyPolicy,
      cookies: support.cookies,
      cookiePreferences: COOKIE_SETTINGS_HASH,
    });
    if (legal) columns.push(legal);
  }

  return columns;
}
