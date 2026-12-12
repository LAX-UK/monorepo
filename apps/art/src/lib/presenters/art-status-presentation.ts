import type { StatusBadgeShape, StatusBadgeTone } from "@auction/ui/lax/status-badge";

export type ArtStatusPresentation = {
  label: string;
  tone: StatusBadgeTone;
  shape?: StatusBadgeShape;
  hint?: string;
};

export type EditionAvailabilityKind = "available" | "sold_out";

const EDITION_AVAILABILITY: Record<EditionAvailabilityKind, ArtStatusPresentation> = {
  available: { label: "Available", tone: "success", shape: "dot" },
  sold_out: { label: "Sold out", tone: "neutral", shape: "check" },
};

/** Public availability is only ever "Available" or "Sold out"; there is no low-stock tier. */
export function resolveEditionAvailabilityPresentation(
  state: EditionAvailabilityKind,
): ArtStatusPresentation {
  return EDITION_AVAILABILITY[state];
}
