# EmptyState

The empty state of the client workspace: a drawing on a warm-paper plate, a 20/28 title, a sentence and the action.

## When to use

- A list or page with nothing in it yet, no search results, no access, not found, or a calm "something went wrong" (`variant="error"`).
- Drawings: easel, frame, gavel, parcel, ledger, plinth, search, lock, ticket, askew. The drawing is lax-fg unless the product sets `--lax-plate-ink` (lax shop and lax art set their accent).
- `layout="inline"` inside a list's card; `"page"` for a whole page (5/7 grid, 4:3 plate). `size="compact"` for narrow panels.

## States

- Empty, error, with a control (search field), with "While you wait" links; inline, page and compact.
- Light and dark: every colour is a `lax-*` token pair, so the dark theme needs nothing extra.
- Densities: the shell sets `data-lax-density="staff"` or `"client"`; portalled layers read it through `LaxDensityProvider`.

## Accessibility

- The drawing is decorative; `headingLevel` keeps one h1 per page; the error variant is announced.
- Focus is the one ring: 2px `lax-focus` (the text colour), offset 2px; inset on rows and cells.

## Exports

`EmptyState`

Source: `packages/ui/src/lax/empty-state.tsx` (file extensions as in the repository).

## Props (from the types)

```ts
export type EmptyStateProps = {
    /**
     * The drawing from the shared LAX set, one per page: easel (start something), frame (nothing
     * on the wall), gavel (bids), parcel (purchases), ledger (money), plinth (a quiet list),
     * search (no results), lock (no access), ticket (not found) or askew (something went wrong).
     * The error variant always shows askew.
     */
    illustration: LaxIllustrationName;
    /** Usually a string; a product may put a visual-only eyebrow line inside it. */
    title: React.ReactNode;
    /**
     * A sentence that says what and why, then what to do. Left out only by a compact state whose
     * title already says it all ("No documents are listed for this work yet").
     */
    description?: React.ReactNode;
    /** One action when the person has one: the primary first, then at most one more. */
    actions?: React.ReactNode;
    /** A control that belongs to the state itself, such as a search field, between the sentence and the actions. */
    control?: React.ReactNode;
    /** Quiet extra routes under the actions ("While you wait"), set apart by a hairline. */
    whileYouWait?: React.ReactNode;
    /**
     * Replaces the drawing and the paper plate, for a plate that is not a drawing (the hatched
     * placeholder of a lot that does not exist). It is decorative, so it is hidden from assistive tech.
     */
    plate?: React.ReactNode;
    /**
     * `inline` sits inside a list's own card; `page` is the larger 5/7 page layout, with the page's
     * h1 unless `headingLevel` says the page already owns its h1.
     */
    layout?: "inline" | "page";
    /** `compact` for a narrow panel or a list row: a smaller plate and tighter padding. */
    size?: "default" | "compact";
    /** `error` is a calm "something went wrong": the askew drawing, announced to assistive tech. */
    variant?: "empty" | "error";
    /**
     * h1 when the state is the whole page, h2 when it replaces a section's content, h3 inside a
     * section, `p` when the page already has its headings and the state is a quiet notice. Defaults
     * to h1 for the page layout and h2 otherwise; a page-layout state under a page that already has
     * its own h1 (a basket, a checkout step) passes h2 so the page keeps one h1.
     */
    headingLevel?: "h1" | "h2" | "h3" | "p";
    className?: string;
};
/**
 * The empty state of the client workspace: the drawing on a warm-paper plate, a 20/28 title, a
 * sentence at reading line height and the action. Inline, it sits beside the text once the space
 * it sits in is 672px wide and stacks below that. As a page (`layout="page"`) it is a 5/7 grid
 * with a 4:3 plate, for not found and route errors; it carries the page's h1 unless told otherwise.
 *
 * The drawing (`text-lax-plate`) is in the foreground colour unless the product sets
 * `--lax-plate-ink`: Shop and lax.art set it to their accent, `--color-product-accent`; Bid
 * sets nothing.
 */
export declare function EmptyState({ illustration, title, description, actions, control, whileYouWait, plate, layout, size, variant, headingLevel, className, }: EmptyStateProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Live: the preview mounts `window.LAX.EmptyState` with React 18. The bar on top switches the theme (`data-theme` on `<html>`, which sets `color-scheme`) and the density (`data-lax-density` on the stage, plus `LaxDensityProvider`). Hover, focus and pressed are shown side by side through `data-force`, a preview-only attribute that copies the kit's own `:hover`, `:focus-visible` and `:active` rules; it is not part of the kit.
