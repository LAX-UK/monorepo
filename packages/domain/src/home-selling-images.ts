/**
 * The pictures beside "Thinking of selling?" on the home page. Pure: the caller supplies the
 * pictures it already read, and this picks which to show and where they come from.
 *
 * In order: works that sold in the newest sale with results, topped up from the next newest;
 * with nothing sold anywhere, the highlights of the sale that is live or coming up; with none of
 * those, the still picture staff chose; and only then the placeholder.
 */

/** Pictures the selling band shows at most. */
export const HOME_SELLING_IMAGES = 2;

export const homeSellingSources = ["sold", "comingUp", "staff", "placeholder"] as const;
export type HomeSellingSource = (typeof homeSellingSources)[number];

export type HomeSellingImagesInput = {
  /**
   * The pictures of sold works for each ended sale with results, newest sale first. Each list is
   * already in that sale's results order (highest price first).
   */
  soldBySale: readonly (readonly (string | null | undefined)[])[];
  /** The pictures of the highlight lots of the lead live or scheduled sale, in catalogue order. */
  comingUp: readonly (string | null | undefined)[];
  /** The still picture staff set for the band, if any. */
  staffImage?: string | null;
  max?: number;
};

export type HomeSellingImages = {
  source: HomeSellingSource;
  imageUrls: string[];
};

function usable(urls: readonly (string | null | undefined)[], max: number): string[] {
  const out: string[] = [];
  for (const url of urls) {
    if (typeof url !== "string") continue;
    const trimmed = url.trim();
    if (trimmed.length === 0 || out.includes(trimmed)) continue;
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

export function resolveHomeSellingImages(input: HomeSellingImagesInput): HomeSellingImages {
  const max = Math.max(1, Math.floor(input.max ?? HOME_SELLING_IMAGES));

  const sold = usable(input.soldBySale.flat(), max);
  if (sold.length > 0) return { source: "sold", imageUrls: sold };

  const comingUp = usable(input.comingUp, max);
  if (comingUp.length > 0) return { source: "comingUp", imageUrls: comingUp };

  const staff = usable([input.staffImage], 1);
  if (staff.length > 0) return { source: "staff", imageUrls: staff };

  return { source: "placeholder", imageUrls: [] };
}
