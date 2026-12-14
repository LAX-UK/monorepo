/**
 * The client kit sheet's route. The page is `app/dev/kit/page.kit.tsx`, a route only in `next dev`
 * and in builds with `LAX_STAFF_KIT_PAGES=1` (see `staffKitPageExtensions`), so a production build
 * has no such page and nothing here decides at run time.
 */
export const CLIENT_KIT_REVIEW_PATH = "/dev/kit";
