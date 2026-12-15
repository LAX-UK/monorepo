"use client";

import { resumeCheckoutPayment } from "@/app/actions/resume-checkout.actions";
import type { OrderSummary } from "@auction/shop-contracts";
import { formatGbpPence } from "@auction/shop-portal/vm";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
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
    <div className="flex flex-col gap-2">
      <Notice
        tone="warning"
        title={`You have a checkout in progress (${formatGbpPence(order.totalPence)})`}
        actions={
          <Button
            variant="primary"
            size="lg"
            type="button"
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
        }
      >
        Resume secure payment or cancel from Stripe to change your basket.
      </Notice>
      {error ? <Notice tone="danger" alert title={error} /> : null}
    </div>
  );
}
