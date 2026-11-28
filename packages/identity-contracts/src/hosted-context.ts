/**
 * Why a person is at a hosted sign-in page, when the product that sent them knows. It changes
 * wording and the way back only; it grants nothing. A product asks with `hosted_context` on its
 * authorize request, and the hosted page honours it only for the Bid client's own request.
 *
 * - `sell`: a person sending work to Bid's specialists.
 * - `auctions`: a person on their way to bid on LAX Auctions, the white-label auction site.
 */
export const HOSTED_CONTEXTS = ["sell", "auctions"] as const;

export type HostedContext = (typeof HOSTED_CONTEXTS)[number];

export function parseHostedContext(value: unknown): HostedContext | null {
  return typeof value === "string" && (HOSTED_CONTEXTS as readonly string[]).includes(value)
    ? (value as HostedContext)
    : null;
}
