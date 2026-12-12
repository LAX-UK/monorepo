# RouteErrorState

A client route that failed to render, in one wording for every client product: "Something went wrong", "Try again", the way home and a reference line.

## When to use

- A route's error boundary. Pass the error, `reset` and the `product` (it names the way home: "Go to the lax bid home page").
- `report` sends the error to error reporting once.

## States

- Page error (h1, focus moves to the heading), section error (h2 or h3, announced politely).
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- Never an assertive alert; the reference line ("Reference 3141592653") is plain text support can match.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`RouteErrorState`, `ERROR_STATE_COPY`, `TRY_AGAIN_IN_A_MOMENT`, `errorPageDescription`, `errorReferenceLine`, `homePageLinkLabel`

Source: `packages/ui/src/lax/route-error-state.tsx`, `packages/ui/src/lax/error-copy.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
type RouteError = Error & {
    digest?: string;
};
/** One of the two ways out of a route error, for a product that draws its own buttons. */
export type RouteErrorAction = {
    kind: "retry";
    priority: "primary";
    label: string;
    onClick: () => void;
} | {
    kind: "home";
    priority: "secondary";
    label: string;
    href: string;
};
export type RouteErrorStateProps = {
    /** What the route's `error.tsx` was given. Its `digest` becomes the reference line. */
    error: RouteError;
    /** The route's `reset`; "Try again" re-renders the segment. */
    reset: () => void;
    /** The product the page belongs to. It names the way home ("Go to the LAX Shop home page"). */
    product: LaxBrandProduct;
    /**
     * Sends the error to the app's error reporting (e.g. the app's `useReportRouteError` body),
     * once per error. An inline function is fine: a new callback on a re-render does not report the
     * same error again.
     */
    report?: (error: RouteError) => void;
    /** Where the way home goes. The product's home page by default. */
    homeHref?: string;
    /** Replaces the way home's label, for a product whose home is not a home page ("Go to my account"). */
    homeLabel?: string;
    /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
    Link?: React.ElementType;
    /** Replaces "Something went wrong", for a failure the page can name. */
    title?: string;
    /**
     * Replaces the standard sentence, e.g. the error message in development. It wraps anywhere, so a
     * long unbroken token (a stack trace path) cannot push a phone screen sideways.
     */
    description?: React.ReactNode;
    /**
     * h1 by default: the state stands in for the page, so the h1 takes focus when it appears and
     * the screen reader reads it from there. h2 or h3 when it replaces one section of a page that
     * keeps its own h1: the page keeps focus, and the state is announced politely instead.
     */
    headingLevel?: "h1" | "h2" | "h3";
    /** Draws the actions with the product's own buttons. The kit's lax buttons when left out. */
    renderAction?: (action: RouteErrorAction) => React.ReactNode;
    className?: string;
};
/**
 * A client route that failed to render, in one wording for every client product (IDS-34):
 * "Something went wrong", the shared sentence, "Try again" and the way home, and a small
 * "Reference {digest}" line support can match to a log (CSW-51). The error is reported through
 * `report` so no route forgets to (CSW-50).
 *
 * One announcement rule (CSW-52): a full-page error (h1) moves focus to its heading, which
 * the screen reader then reads; a section error (h2, h3) is announced through a polite live
 * region that is mounted empty and filled after mount (a region mounted with its text is often
 * not read), with the title and sentence only, not the buttons. Neither is an assertive alert.
 *
 * The page form does not render a landmark: put it inside the route's `<main>` (the layout's, or
 * one of its own when the error replaces the whole page).
 */
export declare function RouteErrorState({ error, reset, product, report, homeHref, homeLabel, Link, title, description, headingLevel, renderAction, className, }: RouteErrorStateProps): import("react/jsx-runtime").JSX.Element;
export {};

/**
 * The one wording for error, not-found and unavailable states in every client product (CSW-48).
 * Contractions with curly apostrophes, no "Please", and one ending: "Try again in a moment."
 * A product's own page may say more, but the title, the ending and the actions come from here.
 */
/** The single ending for a failure the person can retry. */
export declare const TRY_AGAIN_IN_A_MOMENT = "Try again in a moment.";
export declare const ERROR_STATE_COPY: {
    /** The retry action, on every error state. */
    readonly retry: "Try again";
    /** A page, or the whole app, failed to render. */
    readonly error: {
        readonly title: "Something went wrong";
        readonly description: "We couldn’t load this page. Try again in a moment.";
    };
    /** The address matches no page. */
    readonly notFound: {
        readonly title: "We can’t find that page";
        readonly description: "The link may be mistyped, or the page may have moved.";
    };
    /** A service behind the page is down for now; the page itself is fine. */
    readonly unavailable: {
        readonly title: "This isn’t available right now";
        readonly description: "Something on our side isn’t responding. Try again in a moment.";
    };
};
/** The crash page's sentence, naming the product that failed: "We couldn’t load LAX Bid. …". */
export declare function errorPageDescription(product: LaxBrandProduct): string;
/**
 * The small line under a route error that support can match to a log: "Reference 3141592653".
 * The value is the digest Next gives the error.
 */
export declare function errorReferenceLine(digest: string): string;
/** The way out of an error page: "Go to the LAX Shop home page". */
export declare function homePageLinkLabel(product: LaxBrandProduct): string;
```

## Preview

Live: the preview mounts `window.LAX.RouteErrorState` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
