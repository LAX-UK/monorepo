import type { LaxProductId } from "@auction/lax-ecosystem";
import { type PortfolioSourceId, productsOfSources } from "./portfolio-sources";

/** The products whose works could not be read, in source order. */
export function unansweredProducts(unavailable: readonly PortfolioSourceId[]): LaxProductId[] {
  return productsOfSources(unavailable);
}
