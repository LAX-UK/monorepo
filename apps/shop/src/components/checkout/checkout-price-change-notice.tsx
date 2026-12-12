"use client";

import { ShopCommerceButton } from "@/components/shop-commerce-button";
import { ShopNotice } from "@/components/shop-notice";
import {
  type CheckoutPriceChange,
  checkoutPriceChangeText,
} from "@/lib/checkout/checkout-price-recheck";
import { useEffect, useRef } from "react";

type Props = {
  changes: readonly CheckoutPriceChange[];
  pending: boolean;
  onConfirm: () => void;
};

/**
 * Shown when the price moved while the shopper was on the payment step. Payment has not started:
 * they read the new price, then confirm it and pay.
 */
export function CheckoutPriceChangeNotice({ changes, pending, onConfirm }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  // Focus moves here so a keyboard or screen reader user meets the change before the button.
  useEffect(() => {
    ref.current?.focus();
  }, []);

  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <ShopNotice tone="warning" title="A price changed before payment">
        <p>We did not start payment. Check the new price, then confirm to continue.</p>
        <ul className="mt-2 grid gap-1">
          {changes.map((change) => (
            <li key={change.lineId}>
              <strong>{change.title}</strong>. {checkoutPriceChangeText(change)}
            </li>
          ))}
        </ul>
        <ShopCommerceButton
          type="button"
          variant="outline"
          className="mt-2"
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={onConfirm}
        >
          {pending ? "Updating prices…" : "Confirm new prices"}
        </ShopCommerceButton>
      </ShopNotice>
    </div>
  );
}
