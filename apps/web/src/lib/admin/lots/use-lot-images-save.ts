"use client";

import type { StaleEdit } from "@/components/admin/use-stale-edit";
import {
  adminUpdateLotMarketingDetailsResultAction,
  adminUpdateLotResultAction,
} from "@/lib/actions/admin";
import { notify } from "@/lib/ui/notify";
import { isStaleEditCode } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";

export type LotImageSaveEntry = {
  key: string;
  alt: string;
};

/** What a save needs to refuse a change over someone else's: the loaded token, and where to say so. */
export type LotImagesStaleEdit = {
  expectedUpdatedAt: () => string | undefined;
  onStale: (stale: StaleEdit) => void;
};

export function useLotImagesSave(lotId: string, staleEdit?: LotImagesStaleEdit) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lastResult, setLastResult] = useState<"idle" | "ok" | "partial" | "error">("idle");
  /** Why the last save failed, shown beside the photos rather than in a passing toast. */
  const [error, setError] = useState<string | null>(null);

  const save = useCallback(
    (entries: LotImageSaveEntry[]) => {
      setError(null);
      startTransition(async () => {
        const images = entries.map((e) => e.key);
        const alts = entries.map((e) => e.alt);
        const expectedUpdatedAt = staleEdit?.expectedUpdatedAt();
        const r = await adminUpdateLotResultAction(
          lotId,
          expectedUpdatedAt ? { images, expectedUpdatedAt } : { images },
        );
        if (!r.ok && isStaleEditCode(r.errorCode) && staleEdit) {
          // The notice says so beside the photos; nothing was saved.
          const at = r.meta?.currentUpdatedAt;
          staleEdit.onStale({ currentUpdatedAt: typeof at === "string" ? at : undefined });
          setLastResult("error");
          return;
        }
        if (!r.ok) {
          setLastResult("error");
          setError(`The photos were not saved. ${r.error}`);
          return;
        }
        if (entries.length > 0) {
          const altResult = await adminUpdateLotMarketingDetailsResultAction(lotId, {
            imageAlts: alts,
          });
          if (!altResult.ok) {
            setLastResult("partial");
            setError(`The photos were saved, but their alt text was not. ${altResult.error}`);
            router.refresh();
            return;
          }
        }
        setLastResult("ok");
        notify.success("Photos saved");
        router.refresh();
      });
    },
    [lotId, router, staleEdit],
  );

  return { save, pending, lastResult, error };
}
