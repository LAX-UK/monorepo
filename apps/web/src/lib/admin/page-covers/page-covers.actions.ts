"use server";

import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import type { PageCoverKey } from "@auction/types";
import { revalidatePath } from "next/cache";
import type { PageCoverField } from "./page-cover-form";
import type { toRequestBody } from "./page-cover-form";

export type PageCoverResult = { ok: true } | { ok: false; error: string; field?: PageCoverField };

const PATH = "/admin/settings/page-pictures";

type RequestBody = ReturnType<typeof toRequestBody>;

/** Chooses the page's cover picture, or replaces the one chosen. */
export async function setPageCoverAction(
  page: PageCoverKey,
  body: RequestBody,
): Promise<PageCoverResult> {
  return instrumentServerAction("setPageCoverAction", async () => {
    const res = await authedServerFetch(`/admin/page-covers/${page}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 403) {
      return { ok: false, error: "Only catalogue editors can change page pictures." };
    }
    if (res.status === 404) {
      return { ok: false, field: "creditLot", error: "That lot was not found. Check its ID." };
    }
    if (res.status === 409) {
      return {
        ok: false,
        field: "picture",
        error: "That picture is still being processed. Save it again in a moment.",
      };
    }
    if (res.status === 422) {
      return { ok: false, field: "picture", error: "Pictures must be uploaded to LAX." };
    }
    if (!res.ok) return { ok: false, error: "We couldn't save the picture. Try again." };
    revalidatePath(PATH);
    return { ok: true };
  });
}

/** Removes the page's chosen picture, so it shows its automatic cover again. */
export async function clearPageCoverAction(page: PageCoverKey): Promise<PageCoverResult> {
  return instrumentServerAction("clearPageCoverAction", async () => {
    const res = await authedServerFetch(`/admin/page-covers/${page}`, { method: "DELETE" });
    if (res.status === 403) {
      return { ok: false, error: "Only catalogue editors can change page pictures." };
    }
    if (!res.ok) return { ok: false, error: "We couldn't remove the picture. Try again." };
    revalidatePath(PATH);
    return { ok: true };
  });
}
