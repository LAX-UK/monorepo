import { hangLotPhoto } from "@/lib/hang/hang-lot";
import type { HomeCardImage } from "@/lib/home-sections/types";
import { pickCoverLeadLot } from "@/lib/marketing-cover/cover-lead-lot";
import type { Lot } from "@auction/types";

/**
 * The picture a sale row shows, by the one rule for sale pictures: the sale's cover, else the
 * sale's lead lot, else none (the row then draws the hatched placeholder).
 */
export type SalePicture =
  /** Staff's cover: it fills the frame and keeps its focal point in view. */
  | { kind: "cover"; src: string; focal: HomeCardImage["focal"] }
  /** A lot's photograph: shown whole on the mat, as a lot card shows a work. */
  | { kind: "lot"; src: string; lotId: string }
  | { kind: "none" };

type SalePictureSource = {
  /** The sale's cover, when staff set one. */
  cover: HomeCardImage | null;
  /** The lots read for the sale. */
  lots: readonly Lot[];
  featuredLotIds?: readonly string[] | undefined;
  /** Lots the page has already placed; the lead lot is never one of them (each lot appears once). */
  claimed: ReadonlySet<string>;
};

/** The cover, else the lead lot among the lots the page left free, else none. */
export function pickSalePicture({
  cover,
  lots,
  featuredLotIds = [],
  claimed,
}: SalePictureSource): SalePicture {
  if (cover) return { kind: "cover", src: cover.src, focal: cover.focal };
  const lead = pickCoverLeadLot(
    lots.filter((lot) => !claimed.has(lot.id)),
    featuredLotIds,
  );
  const photo = lead ? hangLotPhoto(lead) : null;
  return lead && photo ? { kind: "lot", src: photo.imageSrc, lotId: lead.id } : { kind: "none" };
}

/** The lot ids a set of pictures took, so the sections built after them leave those lots out. */
export function lotIdsOf(pictures: readonly SalePicture[]): string[] {
  return pictures.flatMap((picture) => (picture.kind === "lot" ? [picture.lotId] : []));
}
