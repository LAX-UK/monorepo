/**
 * The id every product's `<main>` carries, and the target of `SkipLink`. Give the landmark
 * `id={MAIN_ID}` and `tabIndex={-1}` so activating the link moves focus into the content, not only
 * the scroll position. The hosted sign-in pages (plain HTML in `@auction/auth`) write the same
 * value by hand.
 *
 * It lives in a file of its own, with no imports, so a client component can read it without
 * bringing the link's class merging along.
 */
export const MAIN_ID = "main-content";
