"use client";

import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function ShopBasketCancelNotice() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const cancelled = searchParams.get("cancelled") === "1";

  if (!cancelled) {
    return null;
  }

  function dismiss() {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("cancelled");
    params.delete("orderId");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  }

  return (
    <Notice
      tone="info"
      title="Checkout was cancelled. Reserved prints were released — review your basket and try again when you are ready."
      actions={
        <Button type="button" variant="link" onClick={dismiss}>
          Close
        </Button>
      }
      className="shop-basket__notice"
    />
  );
}
