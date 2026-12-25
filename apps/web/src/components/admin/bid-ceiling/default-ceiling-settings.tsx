"use client";

import { ChangeCeilingSheet } from "@/components/admin/bid-ceiling/change-ceiling-sheet";
import {
  CEILING_COPY,
  ceilingMoney,
  defaultCeilingHint,
} from "@/lib/admin/bid-ceiling/bid-ceiling-copy";
import { KeyValueList, Section, StaffButton } from "@auction/staff-ui";
import type { BidCeilingView } from "@auction/validators";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Settings › Bidding: the platform default ceiling, and the sheet that changes it. */
export function DefaultCeilingSettings({ view }: { view: BidCeilingView }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Section
      title={CEILING_COPY.defaultLabel}
      description={defaultCeilingHint(view.maximum)}
      action={
        <StaffButton size="sm" variant="secondary" onClick={() => setOpen(true)}>
          Change default
        </StaffButton>
      }
    >
      <KeyValueList
        items={[{ label: CEILING_COPY.defaultLabel, value: ceilingMoney(view.effective) }]}
      />
      <ChangeCeilingSheet
        open={open}
        onOpenChange={setOpen}
        target={{ kind: "platform" }}
        view={view}
        onChanged={() => router.refresh()}
      />
    </Section>
  );
}
