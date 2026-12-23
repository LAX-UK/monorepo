/**
 * The loading skeletons of the list pages. They are server components with no client module in
 * their imports (`../loading/list-page-skeleton.tsx`), so a client page, a route's loading file and
 * a `Suspense` fallback all draw the same markup: this entry only names them for
 * `@auction/staff-ui`.
 */
export { ListPageSkeleton, NeutralPageSkeleton } from "../loading/list-page-skeleton.js";
export type {
  ListPageSkeletonColumn,
  ListPageSkeletonControl,
  ListPageSkeletonPhoneRow,
} from "../loading/list-page-skeleton.js";
