"use client";

import { addMerchandiseVariantToBasket } from "@/app/actions/basket.actions";
import { commerceErrorMessage } from "@/lib/commerce-error-message";
import type { PublicMerchandiseProductDetail } from "@auction/shop-contracts";
import { formatGbpPence } from "@auction/shop-portal/vm";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Props = {
  product: PublicMerchandiseProductDetail;
};

function firstInStockVariantId(product: PublicMerchandiseProductDetail): string {
  const inStock = product.variants.find((variant) => variant.availability === "available");
  return inStock?.variantId ?? product.variants[0]?.variantId ?? "";
}

export function MerchandiseVariantPicker({ product }: Props) {
  const router = useRouter();
  const [selectedVariantId, setSelectedVariantId] = useState(() => firstInStockVariantId(product));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const selected = product.variants.find((variant) => variant.variantId === selectedVariantId);
  const canAdd = Boolean(selected && selected.availability === "available");

  function addToBasket() {
    if (!selectedVariantId || !canAdd) return;
    setError(null);
    startTransition(async () => {
      const result = await addMerchandiseVariantToBasket(selectedVariantId, 1);
      if (!result.ok) {
        setError(
          commerceErrorMessage(
            result.error,
            "Could not add to basket. The variant may have sold out.",
          ),
        );
        return;
      }
      router.push("/basket");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="font-semibold">Choose a variant</legend>
        <ul className="flex flex-col gap-2">
          {product.variants.map((variant) => {
            const soldOut = variant.availability === "sold_out";
            return (
              <li key={variant.variantId}>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="variant"
                    value={variant.variantId}
                    checked={selectedVariantId === variant.variantId}
                    disabled={soldOut}
                    onChange={() => setSelectedVariantId(variant.variantId)}
                  />
                  <span className={soldOut ? "text-on-surface-variant" : undefined}>
                    {variant.sku} · {formatGbpPence(variant.pricePence)} ·{" "}
                    {soldOut ? "Sold out" : "Available"}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <Button
        variant="primary"
        size="lg"
        type="button"
        disabled={pending || !canAdd}
        onClick={addToBasket}
      >
        Add to basket
      </Button>
      {error ? (
        <Notice tone="danger" alert title="Could not add to basket">
          {error}
        </Notice>
      ) : null}
    </div>
  );
}
