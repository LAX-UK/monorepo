// The words the Zoho kit shares with the apps that use it. No "use client": server view models
// (a confirmation's labels, a footnote's field list) import these too, so they are plain values.

/** How a conflict between Zoho and LAX is settled. */
export type ConflictDecision = "kept_lax" | "accepted_zoho";

export const KEEP_LAX_LABEL = "Keep LAX value";
export const ACCEPT_ZOHO_LABEL = "Accept Zoho value";

/** Field names as a sentence fragment: "title", "title and size", "title, size and year". */
export function joinLabels(labels: readonly string[]): string {
  const lower = labels.map((label) => label.toLowerCase());
  if (lower.length <= 1) return lower.join("");
  return `${lower.slice(0, -1).join(", ")} and ${lower[lower.length - 1]}`;
}
