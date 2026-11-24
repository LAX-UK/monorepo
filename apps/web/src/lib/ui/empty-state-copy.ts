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

/** Voice: 404 human-first; search/filter neutral; first-use encouraging; errors apologetic. */
export const EMPTY_STATE_VOICE = {
  notFoundTitle: "We can't find that page",
  notFoundDescription:
    "The page may have moved, ended, or never existed. Return home or search the catalogue.",
  errorTitle: "Something went wrong",
  errorDescription:
    "Something interrupted this view. Try again or return to a safe starting point.",
  filteredTitle: (entity: string) => `No ${entity} match this filter`,
  searchNoResultsTitle: "No results found",
} as const;

export type AppSegment = "marketing" | "dashboard" | "admin" | "task" | "root";

export const ROUTE_ERROR_PRESETS = {
  marketing: {
    title: "Something went wrong",
    homeHref: "/",
    homeLabel: "Back to gallery",
  },
  dashboard: {
    title: "Something went wrong",
    homeHref: "/bids",
    homeLabel: "Go to My bids",
  },
  admin: {
    title: "Admin hiccup",
    homeHref: "/admin",
    homeLabel: "Back to admin home",
  },
  task: {
    title: "Something went wrong",
    homeHref: "/login",
    homeLabel: "Sign in",
  },
  root: {
    title: "Something went wrong",
    homeHref: "/",
    homeLabel: "Back to gallery",
  },
} as const;
