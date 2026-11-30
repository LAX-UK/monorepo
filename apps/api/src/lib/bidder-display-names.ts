import type { IAdminUserDetailReader } from "@auction/persistence/interfaces";

/** Reads the accounts behind bidders; only the by-ids lookup is needed. */
export type BidderIdentityReader = Pick<IAdminUserDetailReader, "getByIds">;

/** The directory lookup takes a bounded number of ids per call. */
const LOOKUP_BATCH = 50;

/**
 * The name (or, without one, the email) of each bidder, by account id. A bidder whose account
 * cannot be read is left out, so a failed batch never hides the names of the others. Call it
 * only for a viewer who is allowed to see who bid.
 */
export async function bidderDisplayNames(
  reader: BidderIdentityReader | null | undefined,
  ids: readonly (string | null | undefined)[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (!reader) return names;
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += LOOKUP_BATCH) {
    batches.push(unique.slice(i, i + LOOKUP_BATCH));
  }
  const results = await Promise.all(batches.map((batch) => reader.getByIds(batch).catch(() => [])));
  for (const user of results.flat()) {
    const label = user.name || user.email;
    if (label) names.set(user.id, label);
  }
  return names;
}
