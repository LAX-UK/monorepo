import { Hono } from "hono";
import type { PageCoverService } from "../services/page-cover/page-cover.service.js";

/** What the public page-cover route reads: the pictures staff chose, nothing about who did. */
export type PageCoverRoutesDeps = { covers: Pick<PageCoverService, "publicCovers"> };

/** A change reaches the pages within a minute; a stale copy may serve while a fresh one loads. */
export const PUBLIC_PAGE_COVERS_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300";

/**
 * Public read for the LAX Bid content pages' cover pictures: the picture staff chose for each
 * page that has one, with its size, focal point, phone crop and look. A page with no pick is
 * absent, and its cover falls to the department picture, the latest sold lot or a plain title.
 */
export function createPageCoverRoutes(deps: PageCoverRoutesDeps) {
  const r = new Hono();

  r.get("/", async (c) => {
    c.header("Cache-Control", PUBLIC_PAGE_COVERS_CACHE_CONTROL);
    return c.json({ data: await deps.covers.publicCovers() });
  });

  return r;
}
