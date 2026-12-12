# GlobalErrorPage

The crash page every client product shows when its root layout fails: the plain LAX mark, what failed, "Try again" and the way home.

## When to use

- Only in `app/global-error.tsx`. That page replaces the root layout, so no app stylesheet, font or theme reaches it: everything it needs is inline, and its colours are a deliberate copy of the `lax-*` values (`GLOBAL_ERROR_PAGE_COLORS`).
- Pass `product` (it names the sentence and the way home: "We couldn’t load lax bid. Try again in a moment.", "Go to the lax bid home page"), `reset`, and the app's font classes as `htmlClassName`.
- For a route that fails inside a working layout use RouteErrorState.

## States

- Light and dark: follows the device setting, or the visitor's saved theme passed as `scheme`.
- Primary "Try again" (ink fill, hover and pressed steps) and the secondary way home (control edge, hover overlay); focus is the 2px ring in the text colour, offset 2px.

## Accessibility

- A plain `<main>` landmark with an inner `role="alert"` wrapper, so landmark navigation and the skip link still find the content. The mark is decorative.

## Exports

`GlobalErrorPage`, `GLOBAL_ERROR_PAGE_COLORS`

Source: `packages/ui/src/lax/global-error-page.tsx`, `packages/ui/src/lax/global-error-page-colors.ts`.

## Props (from the types)

```ts
export type GlobalErrorPageProps = {
    /** The product that failed. It names the sentence and the way home ("Go to the LAX Bid home page"). */
    product: LaxBrandProduct;
    /**
     * "Try again". Usually the `reset` that Next gives `app/global-error.tsx`; an app whose root
     * layout reads the server may pass a full reload instead.
     */
    reset: () => void;
    /** The product's home page. A plain anchor, so the way home is a full page load. */
    homeHref?: string;
    /** Replaces the standard sentence, e.g. the error message in development. */
    description?: string;
    /**
     * Classes for `<html>`, for the app's `next/font` variables (`--font-montserrat` and
     * `--font-outfit`). Without them the page falls back to the brand stacks.
     *
     * The classes alone do not load the fonts. Next emits the `@font-face` rules with the CSS of the
     * module that calls `next/font`, and `global-error.tsx` replaces the root layout, so the root
     * layout's font module never reaches this page. `app/global-error.tsx` must import the app's font
     * objects itself (e.g. `import { montserrat, outfit } from "./fonts"`) and pass
     * `` `${montserrat.variable} ${outfit.variable}` `` here; otherwise the page ships in the fallback
     * stack.
     */
    htmlClassName?: string;
    /**
     * The visitor's saved LAX theme, when they chose one. The root layout's theme bootstrap never
     * runs on this page, so an app with a theme switch reads the saved choice on the client (e.g.
     * `readLaxTheme()`) and passes it here. Without it the page follows the device's setting.
     */
    scheme?: "light" | "dark" | undefined;
};
/**
 * The crash page every client product shows when its root layout fails (`app/global-error.tsx`).
 * That page replaces the root layout, so none of the app's stylesheets, fonts or theme reach it:
 * everything it needs is inline here. It follows the device's light or dark setting, or the
 * visitor's saved theme when the app passes `scheme`.
 *
 * It draws the plain LAX mark, says what failed, and offers "Try again" and the way home. The
 * landmark is a plain `<main>`; the live region is an inner wrapper, so landmark navigation and
 * the skip link still find the main content. Reporting the error stays with the app.
 */
export declare function GlobalErrorPage({ product, reset, homeHref, description, htmlClassName, scheme, }: GlobalErrorPageProps): import("react/jsx-runtime").JSX.Element;
```

## Preview

Static rendition, not live: the component renders its own `<html>` and `<body>`, so it cannot mount inside a preview root. The preview is its real markup and inline styles, rendered with React 18's `renderToStaticMarkup` for `product="bid"`, light and dark. The page theme switch does not apply to it.
