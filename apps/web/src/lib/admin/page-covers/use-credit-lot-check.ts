"use client";

import { useEffect, useState } from "react";
import { isLotId } from "./page-cover-form";
import { type CreditLotFound, lookupCreditLotAction } from "./page-covers.actions";

export type CreditLotCheck =
  | { state: "none" }
  | { state: "checking" }
  | { state: "found"; lot: CreditLotFound }
  | { state: "refused"; error: string };

const NONE: CreditLotCheck = { state: "none" };

/**
 * Checks the lot ID staff entered against the lots, so they see which lot it is (or why it cannot
 * be credited) before they save. Nothing is checked until the entry is a complete ID.
 */
export function useCreditLotCheck(entry: string, enabled: boolean): CreditLotCheck {
  const [checked, setChecked] = useState<{ id: string; result: CreditLotCheck } | null>(null);
  const id = entry.trim();
  const complete = enabled && isLotId(id);

  useEffect(() => {
    if (!complete) return;
    let stale = false;
    void lookupCreditLotAction(id).then((result) => {
      if (stale) return;
      setChecked({
        id,
        result: result.ok
          ? { state: "found", lot: result.lot }
          : { state: "refused", error: result.error },
      });
    });
    return () => {
      stale = true;
    };
  }, [complete, id]);

  if (!complete) return NONE;
  return checked?.id === id ? checked.result : { state: "checking" };
}
