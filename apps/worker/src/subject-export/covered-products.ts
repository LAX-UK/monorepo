import {
  SUBJECT_EXPORT_PRODUCT_INFO,
  type SubjectExportProduct,
} from "@auction/identity-contracts";

/**
 * The products a copy covers, named for a sentence: "LAX Account and LAX Bid", or "LAX Account,
 * LAX Bid, LAX Shop and lax.art" (a last name that already holds "and" is not given another).
 * The README and the summary both say it, so a person can see what a copy includes.
 */
export function coveredProductNames(products: readonly SubjectExportProduct[]): string {
  const names = products.map((product) => SUBJECT_EXPORT_PRODUCT_INFO[product].name);
  const last = names.at(-1);
  if (names.length < 2 || !last || last.includes(" and ")) return names.join(", ");
  return `${names.slice(0, -1).join(", ")} and ${last}`;
}
