"use client";

import {
  type CheckoutPriceChange,
  checkoutPriceChangeText,
} from "@/lib/checkout/checkout-price-recheck";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { useEffect, useId, useRef } from "react";

type Props = {
  changes: readonly CheckoutPriceChange[];
  pending: boolean;
  /** Set when the prices could not be updated; shown here, not as a payment error. */
  error?: string | null;
  onConfirm: () => void;
};

/**
 * Shown when the price moved while the shopper was on the payment step. Payment has not started:
 * they read the new price, confirm it, then pay.
 */
export function CheckoutPriceChangeNotice({ changes, pending, error, onConfirm }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Focus moves here so a keyboard or screen reader user meets the change before the button.
  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this names a notice.
    <div ref={ref} tabIndex={-1} role="group" aria-labelledby={titleId} className="outline-none">
      <Notice tone="warning" title={<span id={titleId}>A price changed before payment</span>}>
        <p>
          We did not start payment. Check the new prices, confirm them, then pay with the button
          below.
        </p>
        <ul className="mt-2 grid gap-1">
          {changes.map((change) => (
            <li key={change.lineId}>
              <strong>{change.title}</strong>. {checkoutPriceChangeText(change)}
            </li>
          ))}
        </ul>
        {error ? (
          <div className="shop-checkout__server-error mt-2" role="alert">
            <p className="shop-checkout__server-error-title">Prices could not be updated</p>
            <p>{error}</p>
          </div>
        ) : null}
        <Button
          variant="secondary"
          type="button"
          className="mt-2"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onConfirm}
        >
          {pending ? "Updating prices…" : "Confirm new prices"}
        </Button>
      </Notice>
    </div>
  );
}
