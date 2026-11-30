"use client";

import { useAdminAction } from "@/components/use-admin-action.client";
import { resolveRegisterConflict } from "@/server/application/admin-register-actions.server";
import {
  CONFLICT_FIELD_LABEL,
  conflictDecisionCopy,
  presentConflictValue,
  setInLaxLine,
} from "@/server/domain/zoho-register.vm";
import type { AdminRegisterConflict } from "@auction/shop-contracts";
import {
  ConfirmActionDialog,
  type ConflictDecision,
  ConflictCard as KitConflictCard,
} from "@auction/staff-ui";
import { useState } from "react";

const REVIEW = "artwork_register.review";

/**
 * A register conflict waiting for a decision, drawn by the kit's `ConflictCard`; this wrapper
 * confirms the choice and settles it through LAX Admin's API.
 */
export function ConflictCard({ conflict }: { conflict: AdminRegisterConflict }) {
  const [deciding, setDeciding] = useState<ConflictDecision | null>(null);
  const action = useAdminAction();
  const copy = deciding ? conflictDecisionCopy(conflict, deciding) : null;

  return (
    <KitConflictCard
      fieldLabel={CONFLICT_FIELD_LABEL[conflict.field]}
      zohoValue={presentConflictValue(conflict.field, conflict.zohoValue)}
      laxValue={presentConflictValue(conflict.field, conflict.laxValue)}
      zohoModifiedAt={conflict.zohoModifiedAt}
      canAcceptZoho={conflict.canAcceptZoho}
      setInLaxLine={setInLaxLine(conflict)}
      requires={REVIEW}
      onChoose={setDeciding}
    >
      {copy && deciding ? (
        <>
          <ConfirmActionDialog
            open
            onOpenChange={(open) => {
              if (!open) setDeciding(null);
            }}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.confirmLabel}
            loading={action.pending}
            onConfirm={async () => {
              const ok = await action.run(
                () =>
                  resolveRegisterConflict({
                    conflictId: conflict.conflictId,
                    resolution: deciding,
                    idempotencyKey: action.idempotencyKey,
                  }),
                copy.success,
              );
              if (ok) setDeciding(null);
            }}
          >
            {action.error}
          </ConfirmActionDialog>
          {action.stepUpDialog}
        </>
      ) : null}
    </KitConflictCard>
  );
}
