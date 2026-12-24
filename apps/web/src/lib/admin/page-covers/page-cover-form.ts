import type { AdminPageCover, PageCoverLook, UnitPoint, UnitRect } from "@auction/types";

/** The fields of the picture form that can carry an error. */
export type PageCoverField = "picture" | "creditLot" | "alt";

export type PageCoverDraft = {
  imageKey: string | null;
  /** The picture's pixel size once measured; null before a picture is chosen or when it failed to load. */
  size: { width: number; height: number } | null;
  focal: UnitPoint;
  /** The area that stays in frame on a phone; absent when staff drew none. */
  phoneCrop: UnitRect | undefined;
  look: PageCoverLook;
  /** The credit lot's id as typed; empty for none. */
  creditLotId: string;
  /** What the picture shows, as typed; empty for none. */
  alt: string;
  /** The text of the picture just removed, until the next picture arrives; null otherwise. */
  removedText: RemovedPictureText | null;
};

export type PageCoverErrors = Partial<Record<PageCoverField, string>>;

const CENTRE: UnitPoint = { x: 0.5, y: 0.5 };
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const UUID = new RegExp(`^${UUID_PATTERN}$`, "i");
const UUID_IN_TEXT = new RegExp(UUID_PATTERN, "i");

export const PAGE_COVER_ERROR_TEXT = {
  picture: "Choose a picture for this page.",
  creditLot: "Enter the lot's ID as it appears in its admin address.",
  alt: "Describe the picture, or credit the lot it shows.",
} as const;

export function emptyDraft(): PageCoverDraft {
  return {
    imageKey: null,
    size: null,
    focal: CENTRE,
    phoneCrop: undefined,
    look: "photo",
    creditLotId: "",
    alt: "",
    removedText: null,
  };
}

/** The form as it starts for a page: empty, or holding what is saved. */
export function draftFromSaved(saved: AdminPageCover | null): PageCoverDraft {
  if (!saved) return emptyDraft();
  return {
    imageKey: saved.imageKey,
    size: { width: saved.width, height: saved.height },
    focal: saved.focal,
    phoneCrop: saved.phoneCrop ?? undefined,
    look: saved.look,
    creditLotId: saved.creditLotId ?? "",
    alt: saved.alt ?? "",
    removedText: null,
  };
}

/**
 * The description and credit lot as they stood when the picture was removed. They belong to that
 * removed picture, so the next picture clears each one that still holds it.
 */
export type RemovedPictureText = { alt: string; creditLotId: string };

/**
 * Removing a picture empties the picture, its size and its framing. The description and credit lot
 * stay in the form but are remembered as the removed picture's text. Removing when there is no
 * picture changes nothing, so an earlier memory is not lost.
 */
export function draftWithoutPicture(draft: PageCoverDraft): PageCoverDraft {
  if (draft.imageKey === null) return draft;
  return {
    ...draft,
    imageKey: null,
    size: null,
    focal: CENTRE,
    phoneCrop: undefined,
    removedText: { alt: draft.alt, creditLotId: draft.creditLotId },
  };
}

/**
 * A newly chosen picture starts with the focal point in the middle and no phone crop. Text that
 * still equals the removed picture's text is cleared, since crediting a lot the picture does not
 * show would be wrong. Text typed or changed since is for the new picture and is kept, as is the
 * look. With no removed picture to compare against nothing is cleared, so a picture that lands
 * while another upload is running never wipes what staff typed.
 */
export function draftWithPicture(
  draft: PageCoverDraft,
  imageKey: string,
  size: PageCoverDraft["size"],
): PageCoverDraft {
  const removed = draft.removedText;
  return {
    ...draft,
    imageKey,
    size,
    focal: CENTRE,
    phoneCrop: undefined,
    creditLotId: removed && draft.creditLotId === removed.creditLotId ? "" : draft.creditLotId,
    alt: removed && draft.alt === removed.alt ? "" : draft.alt,
    removedText: null,
  };
}

/**
 * The lot ID in what staff typed or pasted, which may be the whole admin address of the lot. Text
 * with no ID in it is kept as typed so the form can say what is wrong with it.
 */
export function lotIdFromEntry(entry: string): string {
  const found = entry.match(UUID_IN_TEXT);
  return found ? found[0].toLowerCase() : entry.trim();
}

/** True when the entry is a complete lot ID, so it can be checked against the lots. */
export function isLotId(entry: string): boolean {
  return UUID.test(entry.trim());
}

/** An object cover shows the picture whole, so without a credit line it needs a description. */
function needsDescription(draft: PageCoverDraft): boolean {
  return draft.look === "object" && draft.creditLotId.trim() === "";
}

/** Whether the description is required now, for the form to say so. */
export function descriptionRequired(draft: PageCoverDraft): boolean {
  return needsDescription(draft);
}

export function validateDraft(draft: PageCoverDraft): PageCoverErrors {
  const errors: PageCoverErrors = {};
  if (!draft.imageKey) errors.picture = PAGE_COVER_ERROR_TEXT.picture;
  const lot = draft.creditLotId.trim();
  if (lot && !UUID.test(lot)) errors.creditLot = PAGE_COVER_ERROR_TEXT.creditLot;
  if (needsDescription(draft) && draft.alt.trim() === "") errors.alt = PAGE_COVER_ERROR_TEXT.alt;
  return errors;
}

/** What the API takes. Call only after `validateDraft` finds nothing. */
export function toRequestBody(draft: PageCoverDraft) {
  const lot = draft.creditLotId.trim();
  const alt = draft.alt.trim();
  return {
    imageKey: draft.imageKey as string,
    focal: draft.focal,
    phoneCrop: draft.phoneCrop ?? null,
    look: draft.look,
    creditLotId: lot ? lot : null,
    alt: alt ? alt : null,
  };
}

/** True when the form differs from what is saved, so Save has something to do. */
export function draftDiffers(draft: PageCoverDraft, saved: AdminPageCover | null): boolean {
  const start = draftFromSaved(saved);
  return (
    draft.imageKey !== start.imageKey ||
    draft.look !== start.look ||
    draft.creditLotId.trim() !== start.creditLotId ||
    draft.alt.trim() !== start.alt ||
    draft.focal.x !== start.focal.x ||
    draft.focal.y !== start.focal.y ||
    JSON.stringify(draft.phoneCrop ?? null) !== JSON.stringify(start.phoneCrop ?? null)
  );
}
