import "server-only";

import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { z } from "zod";

const viewSchema = z.object({ imageKey: z.string().nullable() });

export type HomeSellingImageLoad = { ok: true; imageKey: string | null } | { ok: false };

/** Staff's still picture for the home selling band, as staff see it. */
export async function getServerHomeSellingImage(): Promise<HomeSellingImageLoad> {
  const res = await authedServerFetch("/admin/home-selling-image", { method: "GET" }).catch(
    () => null,
  );
  if (!res?.ok) return { ok: false };
  const body: unknown = await res.json().catch(() => null);
  const parsed = viewSchema.safeParse(
    body && typeof body === "object" && "data" in body ? body.data : null,
  );
  return parsed.success ? { ok: true, imageKey: parsed.data.imageKey } : { ok: false };
}
