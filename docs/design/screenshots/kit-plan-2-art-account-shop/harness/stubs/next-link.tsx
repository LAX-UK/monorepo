import type { AnchorHTMLAttributes } from "react";

/** `next/link` for the harness: a plain anchor. */
export function useLinkStatus() {
  return { pending: false };
}
export default function Link({
  href,
  prefetch: _prefetch,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string | { pathname?: string };
  prefetch?: boolean;
}) {
  return <a href={typeof href === "string" ? href : (href.pathname ?? "")} {...rest} />;
}
