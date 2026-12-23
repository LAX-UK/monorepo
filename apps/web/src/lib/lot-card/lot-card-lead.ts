/**
 * A sold lot run on ATG: its hammer is the news, so the card leads with it, before the estimate.
 * Kept apart from `lot-card-line.ts` (which builds the line and pulls in the pricing domain) so a
 * card component can ask this without loading all of that into the browser.
 */
export function lotCardLeadsWithResult(model: { external?: true; label: string }): boolean {
  return model.external === true && model.label === "Sold";
}
