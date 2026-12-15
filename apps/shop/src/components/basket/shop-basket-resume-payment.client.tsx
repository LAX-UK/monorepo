"use client";

import { resumeCheckoutPayment } from "@/app/actions/resume-checkout.actions";
import type { OrderSummary } from "@auction/shop-contracts";
import { formatGbpPence } from "@auction/shop-portal/vm";
import { Button } from "@auction/ui/lax/button";
import { useState, useTransition } from "react";

type Props = {
  order: OrderSummary;
};

export function ShopBasketResumePayment({ order }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The transition ends before the browser leaves for Stripe, so keep the button busy until then.
  const [redirecting, setRedirecting] = useState(false);
  const busy = pending || redirecting;

  return (
    <output className="shop-basket__alert" aria-live="polite">
      <div className="flex flex-col gap-2">
        <p>
          You have a checkout in progress ({formatGbpPence(order.totalPence)}). Resume secure
          payment or cancel from Stripe to change your basket.
        </p>
        {error ? (
          <p className="shop-basket__alert" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          variant="primary"
          size="lg"
          type="button"
          className="w-fit"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => {
            setError(null);
            startTransition(async () => {
              const result = await resumeCheckoutPayment(order.orderId);
              if (result.kind === "error") {
                setError(result.message);
                return;
              }
              setRedirecting(true);
              window.location.href = result.checkoutUrl;
            });
          }}
        >
          {busy ? "Opening payment…" : "Resume payment"}
        </Button>
      </div>
    </output>
  );
}
