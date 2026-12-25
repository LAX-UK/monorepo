"use client";

import { CeilingLoadNotice } from "@/components/admin/bid-ceiling/ceiling-load-notice";
import { ChangeCeilingSheet } from "@/components/admin/bid-ceiling/change-ceiling-sheet";
import { StaffMoneyField } from "@/components/admin/forms/staff-form-fields";
import { CEILING_COPY, lotCeilingHint } from "@/lib/admin/bid-ceiling/bid-ceiling-copy";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { StaffButton, useStaffCan } from "@auction/staff-ui";
import type { BidCeilingView } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";

const FORM_ID = "lot-bid-ceiling";

type Props = {
  lotId: string;
  /** The lot's ceiling as it stands; null when it could not be read (a notice with Try again is shown then). */
  view: BidCeilingView | null;
  /** Whether the lot is in a sale; a lot outside one falls back to the platform default. */
  inSale: boolean;
};

/**
 * The lot form's "Bid ceiling" field, in the Bidding section. Staff with `SALES_ACCESS` (sales
 * managers, administrators) type a new ceiling and save it with a reason in the sheet; everyone
 * else who can open the lot form (cataloguers) sees the figure read-only. A ceiling is set apart
 * from the rest of the lot form because it needs a recent sign-in and a reason in the audit log,
 * so it is never saved with the form's own Save.
 */
export function LotBidCeilingField({ lotId, view, inSale }: Props) {
  const router = useRouter();
  const canEdit = useStaffCan(SALES_ACCESS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const form = useForm<{ bidCeiling: string }>({
    // Someone who cannot change it reads the ceiling that applies, not an empty field.
    defaultValues: { bidCeiling: (canEdit ? view?.override : view?.effective) ?? "" },
  });
  if (!view) return <CeilingLoadNotice subject="lot" />;
  const typed = form.watch("bidCeiling");
  const changed = typed !== (view.override ?? "");
  const hint = canEdit
    ? lotCeilingHint({ inherited: view.inherited, inSale })
    : CEILING_COPY.readOnlyHint;

  return (
    <div className="flex flex-col gap-2 sm:col-span-2">
      <StaffMoneyField
        control={form.control}
        name="bidCeiling"
        formId={FORM_ID}
        label={CEILING_COPY.label}
        description={hint}
        optional={canEdit}
        disabled={!canEdit}
      />
      {canEdit ? (
        <div>
          <StaffButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={!changed}
            onClick={() => setSheetOpen(true)}
          >
            {CEILING_COPY.saveLabel}
          </StaffButton>
        </div>
      ) : (
        <p className="text-staff-sm text-staff-muted">{CEILING_COPY.readOnlyNote}</p>
      )}
      {canEdit ? (
        <ChangeCeilingSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          target={{ kind: "lot", id: lotId }}
          view={view}
          inSale={inSale}
          initialAmount={typed}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
