import type { AnchorHTMLAttributes } from "react";
export function useLinkStatus() {
  return { pending: false };
}
export default function Link({
  href,
  prefetch: _p,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string | { pathname?: string };
  prefetch?: boolean;
}) {
  return <a href={typeof href === "string" ? href : (href.pathname ?? "")} {...rest} />;
}
