"use client";

import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { withdrawSaleRequestAction } from "@/server/application/selling-actions.server";
import { SELLING_ROUTES } from "@/server/domain/selling/selling-routes";
import { Button, FieldError } from "@auction/ui/lax";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Withdraws a request lax has not answered yet, after a confirmation. */
export function WithdrawRequestButton({
  requestId,
  artworkTitle,
}: {
  requestId: string;
  artworkTitle: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const stepUp = useStepUp({ returnTo: SELLING_ROUTES.editions });

  function withdraw() {
    setError(null);
    startTransition(async () => {
      const result = await withdrawSaleRequestAction(requestId);
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "withdraw_sale_request", retry: withdraw });
        return;
      }
      setConfirming(false);
      if (result.status === "error") setError(result.message);
      router.refresh();
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="underline underline-offset-4"
        aria-label={`Withdraw request for ${artworkTitle}`}
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        Withdraw
      </Button>
      {error ? (
        <div className="basis-full">
          <FieldError announce>{error}</FieldError>
        </div>
      ) : null}
      <StepUpDialog
        stepUp={stepUp}
        action={{
          open: confirming,
          onOpenChange: (open) => {
            if (!pending) setConfirming(open);
          },
          title: "Withdraw this request?",
          body: `lax won't review your request for ${artworkTitle}. You can send a new one at any time.`,
          confirmLabel: "Withdraw request",
          cancelLabel: "Keep request",
          tone: "warning",
          loading: pending,
          onConfirm: withdraw,
        }}
      />
    </>
  );
}
