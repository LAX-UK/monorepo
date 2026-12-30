"use server";

import { PAGE_COVERS_TAG } from "@/lib/data/cache-tags";
import { authedServerFetch } from "@/lib/data/http/authed-fetch.server";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { type PageCoverKey, isPageCoverKey } from "@auction/types";
import { revalidatePath, revalidateTag } from "next/cache";
import { type PageCoverField, isLotId, type toRequestBody } from "./page-cover-form";
import { PAGE_PICTURES_PATH, publicPathOf } from "./page-cover-pages";

export type PageCoverResult = { ok: true } | { ok: false; error: string; field?: PageCoverField };

/** A lot a cover may credit, as the editor shows it once found. */
export type CreditLotFound = {
  id: string;
  title: string;
  lotNumber: number | null;
  saleName: string | null;
};

export type CreditLotResult =
  | { ok: true; lot: CreditLotFound }
  | { ok: false; error: string; field?: PageCoverField };

type RequestBody = ReturnType<typeof toRequestBody>;

const NOT_ALLOWED = "Only catalogue editors can change page pictures.";
const UNKNOWN_PAGE = "That page does not have a picture to choose.";

/** What staff are told for each reason the API gives, and the field it belongs to. */
const FAILURES: Record<string, { field: PageCoverField; error: string }> = {
  lot_not_found: { field: "creditLot", error: "That lot was not found. Check its ID." },
  lot_not_sold: {
    field: "creditLot",
    error: "Only a lot that has sold on lax bid can be credited. Choose a sold lot.",
  },
  image_processing: {
    field: "picture",
    error: "That picture is still being processed. Save it again in a moment.",
  },
  image_not_stored: { field: "picture", error: "Pictures must be uploaded to lax." },
};

/** The reason the API gave for a refusal, or null when it gave none we know. */
async function failureOf(res: Response): Promise<{ field: PageCoverField; error: string } | null> {
  const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
  return typeof body?.code === "string" ? (FAILURES[body.code] ?? null) : null;
}

/** A change to a page's picture reaches the admin screen and the public page that shows it. */
function revalidateCover(page: PageCoverKey): void {
  revalidateTag(PAGE_COVERS_TAG, { expire: 0 });
  revalidatePath(PAGE_PICTURES_PATH);
  revalidatePath(publicPathOf(page));
}

/** Chooses the page's cover picture, or replaces the one chosen. */
export async function setPageCoverAction(
  page: PageCoverKey,
  body: RequestBody,
): Promise<PageCoverResult> {
  return instrumentServerAction("setPageCoverAction", async () => {
    if (!isPageCoverKey(page)) return { ok: false, error: UNKNOWN_PAGE };
    const res = await authedServerFetch(`/admin/page-covers/${page}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 403) return { ok: false, error: NOT_ALLOWED };
    if (!res.ok) {
      const failure = await failureOf(res);
      return failure
        ? { ok: false, ...failure }
        : { ok: false, error: "We couldn't save the picture. Try again." };
    }
    revalidateCover(page);
    return { ok: true };
  });
}

/** Removes the page's chosen picture, so it shows its automatic cover again. */
export async function clearPageCoverAction(page: PageCoverKey): Promise<PageCoverResult> {
  return instrumentServerAction("clearPageCoverAction", async () => {
    if (!isPageCoverKey(page)) return { ok: false, error: UNKNOWN_PAGE };
    const res = await authedServerFetch(`/admin/page-covers/${page}`, { method: "DELETE" });
    if (res.status === 403) return { ok: false, error: NOT_ALLOWED };
    if (!res.ok) return { ok: false, error: "We couldn't remove the picture. Try again." };
    revalidateCover(page);
    return { ok: true };
  });
}

/** Checks a lot ID before saving, and gives back the lot's title so staff can see it is the right one. */
export async function lookupCreditLotAction(lotId: string): Promise<CreditLotResult> {
  return instrumentServerAction("lookupCreditLotAction", async () => {
    if (!isLotId(lotId)) {
      return {
        ok: false,
        field: "creditLot",
        error: "That is not a lot ID. Check it and try again.",
      };
    }
    const res = await authedServerFetch(`/admin/page-covers/credit-lots/${lotId}`);
    if (res.status === 403) return { ok: false, error: NOT_ALLOWED };
    if (!res.ok) {
      const failure = await failureOf(res);
      return failure
        ? { ok: false, ...failure }
        : { ok: false, error: "We couldn't check that lot. Try again." };
    }
    const { data } = (await res.json()) as { data: CreditLotFound };
    return { ok: true, lot: data };
  });
}
