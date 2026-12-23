import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { PAGE_COVER_KEYS, PAGE_COVER_LOOKS } from "@auction/types";
import type { AdminPageCover } from "@auction/types";
import { z } from "zod";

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
  updatedAt: z.string(),
  updatedBy: z.string().nullable(),
});

export type AdminPageCoversLoad = { ok: true; covers: AdminPageCover[] } | { ok: false };

/** The pictures staff have chosen for the content pages, as staff see them. */
export async function getServerAdminPageCovers(): Promise<AdminPageCoversLoad> {
  const res = await authedServerFetch("/admin/page-covers", { method: "GET" }).catch(() => null);
  if (!res?.ok) return { ok: false };
  const body: unknown = await res.json().catch(() => null);
  const parsed = z
    .array(pickSchema)
    .safeParse(body && typeof body === "object" && "data" in body ? body.data : null);
  return parsed.success ? { ok: true, covers: parsed.data } : { ok: false };
}
