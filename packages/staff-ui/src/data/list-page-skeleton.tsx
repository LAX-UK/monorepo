"use client";

import {
  ListPageSkeleton as ListPageSkeletonView,
  NeutralPageSkeleton as NeutralPageSkeletonView,
} from "../loading/list-page-skeleton.js";

export type {
  ListPageSkeletonColumn,
  ListPageSkeletonControl,
  ListPageSkeletonPhoneRow,
} from "../loading/list-page-skeleton.js";

/**
 * The list page's loading screen for a client module or a route's `loading` file that takes the
 * kit from `@auction/staff-ui`. It draws the shared markup in `../loading/list-page-skeleton.tsx`
 * (the `@auction/staff-ui/server` entry's `ListPageSkeleton`, for a route that must add no client
 * script) and nothing of its own, so the two cannot drift. It stays a client module so the kit's
 * client set, and with it every route that already ships it, is unchanged (MO14).
 */
export function ListPageSkeleton(props: Parameters<typeof ListPageSkeletonView>[0]) {
  return <ListPageSkeletonView {...props} />;
}

/** The neutral page skeleton, drawn by the shared markup (see `ListPageSkeleton`). */
export function NeutralPageSkeleton() {
  return <NeutralPageSkeletonView />;
}
