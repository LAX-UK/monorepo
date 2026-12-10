import type { AdminPageCover, PageCoverLook, UnitPoint, UnitRect } from "@auction/types";

/** The fields of the picture form that can carry an error. */
export type PageCoverField = "picture" | "creditLot";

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
};

export type PageCoverErrors = Partial<Record<PageCoverField, string>>;

const CENTRE: UnitPoint = { x: 0.5, y: 0.5 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PAGE_COVER_ERROR_TEXT = {
  picture: "Choose a picture for this page.",
  creditLot: "Enter the lot's ID as it appears in its admin address.",
} as const;

export function emptyDraft(): PageCoverDraft {
  return {
    imageKey: null,
    size: null,
    focal: CENTRE,
    phoneCrop: undefined,
    look: "photo",
    creditLotId: "",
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
  };
}

/** A newly chosen picture starts with the focal point in the middle and no phone crop. */
export function draftWithPicture(
  draft: PageCoverDraft,
  imageKey: string,
  size: PageCoverDraft["size"],
): PageCoverDraft {
  return { ...draft, imageKey, size, focal: CENTRE, phoneCrop: undefined };
}

export function validateDraft(draft: PageCoverDraft): PageCoverErrors {
  const errors: PageCoverErrors = {};
  if (!draft.imageKey) errors.picture = PAGE_COVER_ERROR_TEXT.picture;
  const lot = draft.creditLotId.trim();
  if (lot && !UUID.test(lot)) errors.creditLot = PAGE_COVER_ERROR_TEXT.creditLot;
  return errors;
}

/** What the API takes. Call only after `validateDraft` finds nothing. */
export function toRequestBody(draft: PageCoverDraft) {
  const lot = draft.creditLotId.trim();
  return {
    imageKey: draft.imageKey as string,
    focal: draft.focal,
    phoneCrop: draft.phoneCrop ?? null,
    look: draft.look,
    creditLotId: lot ? lot : null,
  };
}

/** True when the form differs from what is saved, so Save and Undo have something to do. */
export function draftDiffers(draft: PageCoverDraft, saved: AdminPageCover | null): boolean {
  const start = draftFromSaved(saved);
  return (
    draft.imageKey !== start.imageKey ||
    draft.look !== start.look ||
    draft.creditLotId.trim() !== start.creditLotId ||
    draft.focal.x !== start.focal.x ||
    draft.focal.y !== start.focal.y ||
    JSON.stringify(draft.phoneCrop ?? null) !== JSON.stringify(start.phoneCrop ?? null)
  );
}
