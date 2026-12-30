"use server";

import { CATALOGUE_HOME_TAG } from "@/lib/data/cache-tags";
import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { revalidatePath, revalidateTag } from "next/cache";

export type HomeSellingImageResult = { ok: true } | { ok: false; error: string };

/** Sets, or clears with null, the still picture beside "Thinking of selling?" on the home page. */
export async function setHomeSellingImageAction(
  imageKey: string | null,
): Promise<HomeSellingImageResult> {
  return instrumentServerAction("setHomeSellingImageAction", async () => {
    const res = await authedServerFetch("/admin/home-selling-image", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageKey }),
    });
    if (res.status === 403) {
      return { ok: false, error: "Only staff who can edit sales can change this." };
    }
    if (res.status === 409) {
      return {
        ok: false,
        error: "That picture is still being processed. Save it again in a moment.",
      };
    }
    if (!res.ok) return { ok: false, error: "We couldn't save the picture. Try again." };
    revalidateTag(CATALOGUE_HOME_TAG, { expire: 0 });
    revalidatePath("/admin/settings/home-page");
    revalidatePath("/");
    return { ok: true };
  });
}
