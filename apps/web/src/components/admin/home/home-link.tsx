import type { LinkComponent } from "@auction/ui/lax/link";
import Link from "next/link";

/**
 * The link Home draws: Next's, without moving the page. A period, department or Try again link
 * changes the figures where the person is looking (H9), so the scroll position stays.
 */
export const HomeLink: LinkComponent = ({ prefetch, ...props }) => (
  <Link scroll={false} {...(prefetch === undefined ? {} : { prefetch })} {...props} />
);
