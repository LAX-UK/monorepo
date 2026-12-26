"use client";

import { StaleEditNotice } from "@/components/admin/stale-edit-notice";
import { useStaleEdit } from "@/components/admin/use-stale-edit";
import type { AdminSaleFormValues } from "@/lib/forms/schemas/admin-sale-form";
import type { Sale } from "@auction/types";
import type { RefObject } from "react";
import type { UseFormReturn } from "react-hook-form";

/** The version of the sale the setup saves against, and what to do when someone else changed it. */
export function useSaleSetupStaleEdit(
  sale: Sale | null,
  form: UseFormReturn<AdminSaleFormValues>,
  defaultValues: AdminSaleFormValues,
  baselineRef: RefObject<AdminSaleFormValues>,
) {
  return useStaleEdit(
    sale?.updatedAt ? new Date(sale.updatedAt).toISOString() : undefined,
    // The person's edited fields keep what they typed; the rest take the reloaded record.
    () => form.reset(baselineRef.current, { keepDirtyValues: true }),
    { defaults: defaultValues, current: () => form.getValues() },
  );
}

export function SaleSetupStaleNotice({
  staleEdit,
}: { staleEdit: ReturnType<typeof useStaleEdit> }) {
  if (!staleEdit.stale) return null;
  return (
    <StaleEditNotice
      record="sale"
      currentUpdatedAt={staleEdit.stale.currentUpdatedAt}
      onReload={staleEdit.reload}
    />
  );
}
