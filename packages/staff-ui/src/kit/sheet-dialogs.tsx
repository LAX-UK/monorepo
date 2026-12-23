"use client";

import * as React from "react";
import { ConfirmActionDialog } from "../panels/staff-dialog.js";
import { StaffButton } from "../primitives/button.js";
import { KitSection, KitState } from "./kit-frame.js";

type Tone = "default" | "danger" | "warning";

const EXAMPLES: ReadonlyArray<{
  tone: Tone;
  label: string;
  open: string;
  title: string;
  description: string;
  confirmLabel: string;
}> = [
  {
    tone: "default",
    label: "Default tone",
    open: "Mark as paid",
    title: "Mark £85.00 to Ada Lovelace as paid?",
    description: "The invoice moves to Paid. You can reopen it later.",
    confirmLabel: "Mark £85.00 paid",
  },
  {
    tone: "warning",
    label: "Warning tone: risky, can be undone",
    open: "Pause payouts",
    title: "Pause payouts for Sale 214?",
    description:
      "Sellers are not paid until you resume payouts. Nothing is lost; resume at any time.",
    confirmLabel: "Pause payouts",
  },
  {
    tone: "danger",
    label: "Danger tone: destructive, cannot be undone",
    open: "Refund",
    title: "Refund £20.00 to Ada Lovelace?",
    description: "The money goes back to the card used. This cannot be undone.",
    confirmLabel: "Refund £20.00",
  },
];

/** The confirm dialog in each of its tones, each opened from a button. */
export function SheetConfirmDialogs() {
  const [openTone, setOpenTone] = React.useState<Tone | null>(null);
  return (
    <KitSection
      id="kit-confirm-dialog"
      title="ConfirmActionDialog"
      description="Confirms a consequential action. The tone sets the confirm button: default (ink), warning (amber, for risky actions that can be undone) and danger (red, for destructive ones)."
    >
      {EXAMPLES.map((example) => (
        <KitState key={example.tone} label={example.label}>
          <StaffButton variant="secondary" onClick={() => setOpenTone(example.tone)}>
            {example.open}
          </StaffButton>
          <ConfirmActionDialog
            open={openTone === example.tone}
            onOpenChange={(open) => setOpenTone(open ? example.tone : null)}
            title={example.title}
            description={example.description}
            confirmLabel={example.confirmLabel}
            tone={example.tone}
            onConfirm={() => setOpenTone(null)}
          />
        </KitState>
      ))}
    </KitSection>
  );
}
