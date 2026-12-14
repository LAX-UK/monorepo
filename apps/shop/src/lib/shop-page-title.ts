import { productPageTitle } from "@auction/branding";

/** A tab title: the page name, then the product, written as every LAX product writes it. */
export function shopPageTitle(page: string): string {
  return productPageTitle("shop", page);
}
