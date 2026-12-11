/**
 * The one sentence a screen reader hears for a picture of a work, so a lot, an edition and an
 * artwork read the same on every product. Pure and dependency-free: it is exported on its own
 * (`@auction/domain/artwork-alt`) so a page carries none of the rest of the domain.
 *
 * "Title, by Artist, year. Medium." A part that is missing is left out with its punctuation.
 * The second and later pictures of a work say which one they are instead of repeating the
 * details: "Title, by Artist. Image 2 of 4."
 */

export type ArtworkAltSubject = {
  title: string;
  /** From the artist registry; absent for a department that has no artist (a watch, a car). */
  artist?: string | null | undefined;
  /** The year made, as written ("1968", "c. 1890"); lots have none today. */
  year?: string | number | null | undefined;
  medium?: string | null | undefined;
};

export type ArtworkAltInput = ArtworkAltSubject & {
  /** Alt text staff wrote for this picture; it always wins. */
  staffAlt?: string | null | undefined;
  /** This picture's place among the work's pictures, counted from 1. */
  position?: { index: number; count: number } | undefined;
};

function clean(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

/** The text without trailing full stops, commas, semicolons or colons, so a sentence closes once. */
function withoutTrailingPunctuation(text: string): string {
  return text.replace(/[\s.,;:]+$/u, "");
}

function sentence(parts: readonly string[]): string {
  const text = parts.filter((part) => part !== "").join(", ");
  return text === "" ? "" : `${withoutTrailingPunctuation(text)}.`;
}

function isLaterPicture(
  position: ArtworkAltInput["position"],
): position is { index: number; count: number } {
  return position !== undefined && position.count > 1 && position.index > 1;
}

export function artworkAlt(input: ArtworkAltInput): string {
  const staff = clean(input.staffAlt);
  if (staff !== "") return staff;

  const title = clean(input.title);
  const artist = clean(input.artist);
  const byArtist = artist === "" ? "" : `by ${artist}`;

  if (isLaterPicture(input.position)) {
    const { index, count } = input.position;
    const who = sentence([title, byArtist]);
    const which = `Image ${index} of ${count}.`;
    return who === "" ? which : `${who} ${which}`;
  }

  const medium = withoutTrailingPunctuation(clean(input.medium));
  const identity = sentence([title, byArtist, clean(input.year)]);
  return [identity, medium === "" ? "" : `${medium}.`].filter((part) => part !== "").join(" ");
}

/** The alt for each of a work's pictures; `staffAlts` lines up with the pictures by index. */
export function artworkImageAlts(
  subject: ArtworkAltSubject,
  count: number,
  staffAlts?: readonly (string | null | undefined)[],
): string[] {
  return Array.from({ length: count }, (_, i) =>
    artworkAlt({ ...subject, staffAlt: staffAlts?.[i], position: { index: i + 1, count } }),
  );
}
