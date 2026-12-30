"use client";

import { resumeCheckoutPayment } from "@/app/actions/resume-checkout.actions";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { useState, useTransition } from "react";

type Props = {
  orderId: string;
};

/**
 * Shown on the payment step when the shopper came back without finishing their bank's card check.
 * Nothing was charged, and the basket and order are kept, so they can try the same card again or
 * pick another way to pay. Both open Stripe's secure payment page for this same order, which
 * lists the card and the other methods; neither starts a second order.
 */
export function CheckoutBankCheckNotice({ orderId }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The transition ends before the browser leaves for Stripe, so keep the buttons busy until then.
  const [redirecting, setRedirecting] = useState(false);
  const busy = pending || redirecting;

  const reopenPayment = () => {
    setError(null);
    startTransition(async () => {
      const result = await resumeCheckoutPayment(orderId);
      if (result.kind === "error") {
        setError(result.message);
        return;
      }
      setRedirecting(true);
      window.location.href = result.checkoutUrl;
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <Notice
        tone="warning"
        title="Your bank check was not finished"
        actions={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="primary"
              size="lg"
              type="button"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={reopenPayment}
            >
              {busy ? "Opening payment…" : "Try the same card again"}
            </Button>
            <Button
              variant="secondary"
              size="lg"
              type="button"
              disabled={busy}
              onClick={reopenPayment}
            >
              Choose another method
            </Button>
          </div>
        }
      >
        Nothing was charged. Your basket and order are saved, and your prints stay reserved for a
        little while.
      </Notice>
      {error ? <Notice tone="danger" alert title={error} /> : null}
    </div>
  );
}
