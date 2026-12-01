"use client";

import { revokeConsequence } from "@/lib/buyer-agents/authorisation-presenter";
import { revokeBuyerAgentAuthorisationAction } from "@/lib/legal-entity/buyer-agent-authorisation.actions";
import { notify } from "@/lib/ui/notify";
import type { BuyerAgentAuthorisationView } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { Dialog } from "@auction/ui/lax/dialog";
import { Field } from "@auction/ui/lax/field";
import { TextArea } from "@auction/ui/lax/input";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  legalEntityId: string;
  entityName: string;
  authorisation: BuyerAgentAuthorisationView;
  onClose: () => void;
};

/** Revokes a buyer agent's authorisation, with a short reason kept in the activity log. */
export function RevokeAuthorisationDialog({
  legalEntityId,
  entityName,
  authorisation,
  onClose,
}: Props) {
  const router = useRouter();
  const id = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const submit = () => {
    if (reason.trim().length < 3) {
      setError("Give a short reason.");
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await revokeBuyerAgentAuthorisationAction(
        legalEntityId,
        authorisation.id,
        reason,
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      notify.success(`${authorisation.userName} can no longer bid for ${entityName}`);
      onClose();
      router.refresh();
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Revoke this authorisation?"
      description={revokeConsequence(authorisation, entityName)}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            Keep it
          </Button>
          <Button type="submit" form={`${id}-form`} variant="danger" loading={busy}>
            {busy ? "Revoking…" : "Revoke authorisation"}
          </Button>
        </>
      }
    >
      {/* One field: its error shows under the field only, announced as it appears. */}
      <form
        id={`${id}-form`}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Field
          label="Reason"
          id={`${id}-reason`}
          description="Kept with the authorisation in your organisation's activity."
          error={error}
          announce
        >
          <TextArea
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (error) setError(null);
            }}
            placeholder="For example, no longer buying for us"
          />
        </Field>
      </form>
    </Dialog>
  );
}
