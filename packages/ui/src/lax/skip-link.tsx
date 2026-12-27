import { cn } from "../lib/utils.js";

/**
 * The id every product's `<main>` carries, and the target of `SkipLink`. Give the landmark
 * `id={MAIN_ID}` and `tabIndex={-1}` so activating the link moves focus into the content, not only
 * the scroll position. The hosted sign-in pages (plain HTML in `@auction/auth`) write the same
 * value by hand.
 */
export const MAIN_ID = "main-content";

/**
 * "Skip to content": the first stop for a keyboard user. Parked above the viewport until it takes
 * focus, then drawn at the top left over the page. It does not use `sr-only`: shop and lax art
 * define their own unlayered `.sr-only`, which would beat the focus styles. Render it once per
 * document, before the header, and point it at a `<main id={MAIN_ID} tabIndex={-1}>`.
 */
export function SkipLink({ className }: { className?: string }) {
  return (
    <a
      href={`#${MAIN_ID}`}
      className={cn(
        "fixed top-3 left-3 z-[100] -translate-y-[200%] rounded-lax-control bg-lax-ink px-4 py-2 font-lax text-lax-ui font-medium text-lax-on-ink focus-visible:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lax-focus",
        className,
      )}
    >
      Skip to content
    </a>
  );
}
