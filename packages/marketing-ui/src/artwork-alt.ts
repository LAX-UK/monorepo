/**
 * The one sentence a screen reader hears for a picture of a work, so a lot, an edition and an
 * artwork read the same on every product. Pure and dependency-free, so it is exported on its own
 * path (`@auction/marketing-ui/artwork-alt`) and a page carries none of the rest of the kit.
 * Call it on the server, where a view model is built, and pass the finished string down.
 *
 * "Title, by Artist, year. Medium." A part that is missing is left out with its punctuation.
 * The second and later pictures of a work say which one they are instead of repeating the
 * details: "Title, by Artist. Image 2 of 4." A picture with a named view says that instead:
 * "Title, by Artist. Reverse."
 */

/** The two faces of a piece that is shown as a pair (a coin or a medal), in picture order. */
export const FACE_CAPTIONS = ["Obverse", "Reverse"] as const;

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
  /** The name of this picture's view ("Reverse"); said in place of "Image n of m". */
  view?: string | null | undefined;
};

function clean(value: string | number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

/** The text without trailing full stops, commas, semicolons or colons. */
function withoutTrailingPunctuation(text: string): string {
  return text.replace(/[\s.,;:]+$/u, "");
}

/** Closes a sentence once: a text that already ends in ? ! or an ellipsis is left as it is. */
function closed(text: string): string {
  const trimmed = text.trim();
  if (/[?!…]$/u.test(trimmed)) return trimmed;
  return `${withoutTrailingPunctuation(trimmed)}.`;
}

function sentence(parts: readonly string[]): string {
  const text = parts.filter((part) => part !== "").join(", ");
  return text === "" ? "" : closed(text);
}

function join(sentences: readonly string[]): string {
  return sentences.filter((part) => part !== "").join(" ");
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
  const view = clean(input.view);
  const viewSentence = view === "" ? "" : closed(view);

  if (isLaterPicture(input.position)) {
    const { index, count } = input.position;
    const which = viewSentence === "" ? `Image ${index} of ${count}.` : viewSentence;
    return join([sentence([title, byArtist]), which]);
  }

  const medium = clean(input.medium);
  return join([
    sentence([title, byArtist, clean(input.year)]),
    medium === "" ? "" : closed(medium),
    viewSentence,
  ]);
}

/**
 * The alt for each of a work's pictures; `staffAlts` and `views` line up with the pictures by
 * index.
 */
export function artworkImageAlts(
  subject: ArtworkAltSubject,
  count: number,
  staffAlts?: readonly (string | null | undefined)[],
  views?: readonly (string | null | undefined)[],
): string[] {
  return Array.from({ length: count }, (_, i) =>
    artworkAlt({
      ...subject,
      staffAlt: staffAlts?.[i],
      view: views?.[i],
      position: { index: i + 1, count },
    }),
  );
}
