import type { LotPageViewer } from "@/lib/lot-page/lot-page-viewer";

/** Longest the bid area waits to learn who is looking before the page goes on as signed out. */
export const LOT_PAGE_VIEWER_TIMEOUT_MS = 5_000;

/**
 * Reads the caller's part of the lot page; null when it cannot be read (the page stays signed
 * out). Rejects when the read takes longer than {@link LOT_PAGE_VIEWER_TIMEOUT_MS}.
 */
export async function fetchLotPageViewer(lotId: string): Promise<LotPageViewer | null> {
  const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/me`, {
    credentials: "same-origin",
    cache: "no-store",
    signal: AbortSignal.timeout(LOT_PAGE_VIEWER_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const body = (await res.json()) as { data?: LotPageViewer };
  return body.data ?? null;
}
