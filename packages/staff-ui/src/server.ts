/**
 * What a server component may import from the staff kit: the loading skeletons, the page header,
 * and the theme and nav-cookie helpers. They run on the server and none reaches a client module.
 *
 * Next adds every client module a server file's import graph reaches to the route's script, used
 * or not, so a layout or loading file that imports from `@auction/staff-ui` (whose entry
 * re-exports the whole kit) ships that whole client set on every route under it. This entry has
 * only what is safe, and takes the skeleton bar from the LAX kit file that imports nothing client. `server-entry.test.ts` fails when a file reachable from here
 * carries a `"use client"` directive or imports anything else from outside the package.
 */
export { cn } from "./lib/cn.js";
export { DetailPageSkeleton } from "./loading/detail-page-skeleton.js";
export { PageHeader, STAFF_PAGE_TITLE_CLASS } from "./shell/page-header.js";
export type { PageHeaderProps } from "./shell/page-header.js";
export { Skeleton } from "@auction/ui/lax/skeleton";
