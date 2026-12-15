import "server-only";

import { PAGE_COVERS_TAG } from "@/lib/data/cache-tags";
import { readJsonBody } from "@/lib/data/http/envelope";
import { getServerApiBase } from "@/lib/data/http/server-api-base";
import { PAGE_COVER_KEYS, PAGE_COVER_LOOKS } from "@auction/types";
import type { PageCoverKey, PageCoverPick } from "@auction/types";
import { z } from "zod";

/** A change reaches the page within a minute; the tag drops the copy sooner when staff save. */
const PAGE_COVERS_REVALIDATE_SECONDS = 60;

const unit = z.number().min(0).max(1);

const pickSchema = z.object({
  pageKey: z.enum(PAGE_COVER_KEYS),
  imageKey: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  focal: z.object({ x: unit, y: unit }),
  phoneCrop: z.object({ x: unit, y: unit, width: unit, height: unit }).nullable(),
  look: z.enum(PAGE_COVER_LOOKS),
  creditLotId: z.string().nullable(),
  alt: z.string().nullable(),
});

/**
 * The picture staff chose for a page, or null when they chose none or the read failed. A failed
 * read is a page without a pick, never an error: the cover falls to the next picture in the rule.
 */
export async function getPublicPageCover(page: PageCoverKey): Promise<PageCoverPick | null> {
  try {
    const res = await fetch(`${getServerApiBase()}/page-covers`, {
      next: { revalidate: PAGE_COVERS_REVALIDATE_SECONDS, tags: [PAGE_COVERS_TAG] },
    });
    if (!res.ok) return null;
    const body = await readJsonBody(res);
    const parsed = z
      .array(pickSchema)
      .safeParse(body && typeof body === "object" && "data" in body ? body.data : null);
    return parsed.success ? (parsed.data.find((pick) => pick.pageKey === page) ?? null) : null;
  } catch {
    return null;
  }
}
