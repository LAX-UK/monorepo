import type { ListLotsParams } from "@/lib/data/contracts";
import type { Lot } from "@auction/types";

/** The public lot list serves at most this many lots a request. */
export const ARTIST_LOTS_REQUEST_SIZE = 100;

/** A hard stop per status, so a runaway list cannot loop; reaching it is logged. */
export const ARTIST_LOTS_CEILING = 500;

type LotLister = { list(params: ListLotsParams): Promise<Lot[]> };

type ArtistLotStatus = "active" | "scheduled" | "ended";

const STATUS_SORT: Record<ArtistLotStatus, NonNullable<ListLotsParams["sort"]>> = {
  active: "endingAsc",
  scheduled: "endingAsc",
  ended: "endedDesc",
};

async function listAllWithStatus(
  reader: LotLister,
  artistId: string,
  status: ArtistLotStatus,
): Promise<Lot[]> {
  const lots: Lot[] = [];
  while (lots.length < ARTIST_LOTS_CEILING) {
    const page = await reader.list({
      artistId,
      status,
      limit: ARTIST_LOTS_REQUEST_SIZE,
      offset: lots.length,
      sort: STATUS_SORT[status],
    });
    lots.push(...page);
    if (page.length < ARTIST_LOTS_REQUEST_SIZE) return lots;
  }
  console.warn(
    `[artist lots] ${status} lots of artist ${artistId} reached the ${ARTIST_LOTS_CEILING} lot ceiling; later lots are not listed`,
  );
  return lots;
}

/**
 * Every public lot of an artist, paged through the public lot list (the same visibility rules as
 * the directory's lot count, which the API applies to every public read): active, then scheduled,
 * then ended, each status read concurrently and in its own order. A lot of a live ATG sale that is
 * still a draft here is listed under both open statuses, so lots are kept once by id.
 */
export async function loadArtistPublicLots(reader: LotLister, artistId: string): Promise<Lot[]> {
  const groups = await Promise.all([
    listAllWithStatus(reader, artistId, "active"),
    listAllWithStatus(reader, artistId, "scheduled"),
    listAllWithStatus(reader, artistId, "ended"),
  ]);
  const seen = new Set<string>();
  const lots: Lot[] = [];
  for (const lot of groups.flat()) {
    if (seen.has(lot.id)) continue;
    seen.add(lot.id);
    lots.push(lot);
  }
  return lots;
}
