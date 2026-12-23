"use client";

import type { LinkComponent } from "@auction/ui/lax/link";
import NextLink from "next/link";

// A client module, so the two links can be handed as props to kit components that are client
// components themselves (the button links of the live strip and Sales): a function made on the
// server cannot cross that boundary, a client reference can.

/**
 * The link for anything that leaves Home: a KPI tile, a department row, a money pipeline row.
 * Next's own, so the next page opens at the top.
 */
export const HomePageLink: LinkComponent = ({ prefetch, ...props }) => (
  <NextLink {...(prefetch === undefined ? {} : { prefetch })} {...props} />
);

/**
 * The link for a change that stays on Home: a period, a department or Try again. It changes the
 * figures where the person is looking (H9), so the scroll position stays.
 */
export const HomeStateLink: LinkComponent = ({ prefetch, ...props }) => (
  <NextLink scroll={false} {...(prefetch === undefined ? {} : { prefetch })} {...props} />
);
