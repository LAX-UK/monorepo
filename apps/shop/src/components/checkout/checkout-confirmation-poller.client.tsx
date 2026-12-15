"use client";

import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type Props = {
  /** Payment may still settle: refresh every few seconds, then stop and offer a manual check. */
  active: boolean;
  /** The payment window has closed: refresh only now and then, for a late paid notice. */
  slow?: boolean;
  orderId?: string;
  /** A guest's order page; a guest has no order history to go to. */
  guestOrderHref?: string;
};

export const FAST_POLL_MS = 3_000;
export const FAST_POLL_MAX_ATTEMPTS = 10;
export const SLOW_POLL_MS = 30_000;
export const SLOW_POLL_MAX_ATTEMPTS = 20;

/**
 * Refreshes confirmation while payment processes, a bounded number of times. After that it says
 * the payment is still processing and points to the shopper's orders.
 */
export function CheckoutConfirmationPoller({
  active,
  slow = false,
  orderId,
  guestOrderHref,
}: Props) {
  const router = useRouter();
  const [pollingEnded, setPollingEnded] = useState(false);
  const polling = active || slow;

  useEffect(() => {
    if (!polling) {
      return;
    }
    const every = slow ? SLOW_POLL_MS : FAST_POLL_MS;
    const max = slow ? SLOW_POLL_MAX_ATTEMPTS : FAST_POLL_MAX_ATTEMPTS;
    let attempts = 0;
    setPollingEnded(false);
    const interval = setInterval(() => {
      attempts += 1;
      router.refresh();
      if (attempts >= max) {
        clearInterval(interval);
        setPollingEnded(true);
      }
    }, every);
    return () => clearInterval(interval);
  }, [polling, slow, router]);

  if (!polling) {
    return null;
  }

  const links = (
    <div className="flex flex-wrap gap-3">
      <Button variant="primary" size="lg" type="button" onClick={() => router.refresh()}>
        Check payment status
      </Button>
      {guestOrderHref ? (
        <ButtonLink Link={Link} href={guestOrderHref}>
          View order
        </ButtonLink>
      ) : (
        <>
          {orderId ? (
            <ButtonLink Link={Link} href={`/account/orders/${orderId}`}>
              View order
            </ButtonLink>
          ) : null}
          <ButtonLink Link={Link} href="/account/orders">
            Order history
          </ButtonLink>
        </>
      )}
    </div>
  );

  if (slow) {
    return (
      <div className="shop-checkout__processing-status">
        <Notice
          tone={pollingEnded ? "warning" : "info"}
          title={
            pollingEnded
              ? "We have stopped checking automatically. If you were charged, your order will appear in your orders."
              : "If you were charged, your order will appear here. This page checks now and then."
          }
        />
        {pollingEnded ? links : null}
      </div>
    );
  }

  return (
    <div className="shop-checkout__processing-status">
      <Notice
        tone={pollingEnded ? "warning" : "info"}
        title={
          pollingEnded
            ? "Payment is still processing. Check again, or look in your orders: if you were charged, your order will appear there."
            : "Payment is processing. This page updates automatically."
        }
      />
      {pollingEnded ? links : null}
    </div>
  );
}
