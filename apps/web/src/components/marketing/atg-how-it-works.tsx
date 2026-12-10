"use client";

import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import { SaleTypeExplainerPopover } from "@/components/marketing/sale-type-explainer";
import { ATG_HOW_IT_WORKS_LABEL } from "@/lib/catalog/atg-public-copy";
import type { SaleFormatExplainerContext } from "@/lib/sale-format-explainer";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";

/** A sale run on the partner platform is an online sale; the platform picks the popover's text. */
const ATG_EXPLAINER_CONTEXT: SaleFormatExplainerContext = {
  deliveryMode: "online",
  platform: "atg",
};

/** "How bidding on ATG works": the same popover as the sale page's format line, opened from the panel. */
export function AtgHowItWorks() {
  return (
    <SaleTypeExplainerPopover context={ATG_EXPLAINER_CONTEXT} align="start">
      <Button
        type="button"
        variant="ghost"
        className={cn(
          "h-auto min-h-0 w-fit p-0 hover:bg-transparent active:bg-transparent",
          LOT_TEXT_LINK,
        )}
      >
        {ATG_HOW_IT_WORKS_LABEL}
      </Button>
    </SaleTypeExplainerPopover>
  );
}
