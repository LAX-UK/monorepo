import { type ReactNode, ViewTransition } from "react";

/**
 * The page change on lax bid: the page that leaves fades out and the page that arrives fades in,
 * once, on the page tokens (`--lax-motion-page-out` / `--lax-motion-page-in`, see
 * `marketing-header.css`). It is a route group's `template.tsx`, which Next mounts again for each
 * page, so the boundary exits and enters with the page. Everything else is `default="none"`: the
 * header, the tab bar and the footer are outside it and never take part, and a page that loads
 * (not changes) or updates in place does not animate. It draws no element and ships no JavaScript.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition default="none" enter="lax-page-in" exit="lax-page-out">
      {children}
    </ViewTransition>
  );
}
