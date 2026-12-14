import type { EmptyStateIllustrationKey } from "@/components/illustrations/empty-state-illustrations";

/** Context drives tone, visuals, and default CTAs (see empty-state UX plan). */
export type EmptyStateContext = "firstUse" | "noResults" | "filtered" | "error" | "completion";

/** Suggested illustration per context when callers omit an explicit key. */
export const CONTEXT_DEFAULT_ILLUSTRATION: Record<
  EmptyStateContext,
  EmptyStateIllustrationKey | null
> = {
  firstUse: "queue",
  noResults: "search",
  filtered: "search",
  error: "error",
  completion: null,
};
