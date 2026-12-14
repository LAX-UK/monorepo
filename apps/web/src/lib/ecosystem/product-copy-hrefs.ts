import { loadBidFamilyLinks } from "@/lib/ecosystem/product-directory.server";
import type { LaxFamilyMemberId } from "@auction/lax-ecosystem";
import type { ProductCopyHrefs } from "@auction/marketing-ui/product-copy/product-copy";

/**
 * Where running copy that names another product can send the reader: the family bar's own links,
 * so a name only becomes a link where the bar would show that product too.
 */
export function bidProductCopyHrefs(): ProductCopyHrefs {
  return loadBidFamilyLinks().reduce<Partial<Record<LaxFamilyMemberId, string>>>((hrefs, link) => {
    hrefs[link.id] = link.href;
    return hrefs;
  }, {});
}
