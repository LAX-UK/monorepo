import type { LaxFamilyLinkVm, LaxFamilyMemberId } from "@auction/lax-ecosystem";
import type { ProductCopyHrefs } from "@auction/marketing-ui/product-copy/product-copy";

/**
 * Where running copy that names another product can send the reader: the family bar's own links,
 * so a name only becomes a link where the bar would show that product too.
 */
export function productCopyHrefs(links: readonly LaxFamilyLinkVm[]): ProductCopyHrefs {
  return links.reduce<Partial<Record<LaxFamilyMemberId, string>>>((hrefs, link) => {
    hrefs[link.id] = link.href;
    return hrefs;
  }, {});
}
