"use client";

import type { StaffLinkProps } from "@auction/staff-ui";
import type { MouseEvent } from "react";

/** A plain left click; modified and middle clicks keep the browser's own behaviour. */
function isPlainClick(event: MouseEvent<HTMLAnchorElement>): boolean {
  return !(
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

/**
 * A tab link for a page whose server render already holds every section and only shows the one
 * named in `?tab=`. A click records the new address with the History API, which Next.js keeps in
 * step with `useSearchParams`, so the section switches at once without fetching the page again.
 *
 * A router navigation here would re-render the whole page on the server only to show content the
 * browser already has, and its transition can be left suspended for good (React never retries it),
 * so the click does nothing. It stays a real link: open in a new tab, copy link and middle click
 * work as before.
 */
export function InPageTabLink({
  href,
  onClick,
  prefetch: _prefetch,
  children,
  ...rest
}: StaffLinkProps) {
  return (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (!isPlainClick(event)) return;
        event.preventDefault();
        window.history.pushState(null, "", href);
      }}
    >
      {children}
    </a>
  );
}
