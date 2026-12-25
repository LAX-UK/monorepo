"use client";

import { CeilingLoadNotice } from "@/components/admin/bid-ceiling/ceiling-load-notice";
import { ChangeCeilingSheet } from "@/components/admin/bid-ceiling/change-ceiling-sheet";
import {
  CEILING_COPY,
  ceilingMoney,
  saleCeilingHint,
} from "@/lib/admin/bid-ceiling/bid-ceiling-copy";
import { SALES_ACCESS } from "@/lib/navigation/staff-nav-access";
import { KeyValueList, Section, StaffButton, useStaffCan } from "@auction/staff-ui";
import type { BidCeilingView } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Props = {
  saleId: string;
  /** The sale's ceiling as it stands; null when it could not be read (a notice with Try again stands in). */
  view: BidCeilingView | null;
};

/**
 * The sale Overview's "Bidding" panel: the ceiling that applies to every lot in the sale unless a
 * lot sets its own, and, for sales managers and administrators, the "Change ceiling" sheet.
 */
export function SaleBiddingPanel({ saleId, view }: Props) {
  const router = useRouter();
  const canChange = useStaffCan(SALES_ACCESS);
  const [open, setOpen] = useState(false);
  if (!view) return <CeilingLoadNotice subject="sale" />;

  return (
    <Section
      title="Bidding"
      description={saleCeilingHint(view.platformDefault)}
      action={
        canChange ? (
          <StaffButton size="sm" variant="secondary" onClick={() => setOpen(true)}>
            Change ceiling
          </StaffButton>
        ) : undefined
      }
    >
      <KeyValueList items={[{ label: CEILING_COPY.label, value: ceilingMoney(view.effective) }]} />
      {canChange ? (
        <ChangeCeilingSheet
          open={open}
          onOpenChange={setOpen}
          target={{ kind: "sale", id: saleId }}
          view={view}
          onChanged={() => router.refresh()}
        />
      ) : null}
    </Section>
  );
}
