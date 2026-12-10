"use client";

import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import { ATG_HOW_IT_WORKS_LABEL } from "@/lib/catalog/atg-public-copy";
import type { SaleFormatExplainerContext } from "@/lib/sale-format-explainer";
import { Popover, PopoverContent, PopoverTrigger } from "@auction/ui/components/popover";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import dynamic from "next/dynamic";

/**
 * The explainer's words and their code load when the popover first opens, so a lot page of a sale
 * run on the partner platform does not carry them in its first JavaScript.
 */
const ExplainerPanel = dynamic(
  () =>
    import("@/components/marketing/sale-type-explainer").then((m) => m.SaleFormatExplainerPanel),
  { ssr: false },
);

/** A sale run on the partner platform is an online sale; the platform picks the popover's text. */
const ATG_EXPLAINER_CONTEXT: SaleFormatExplainerContext = {
  deliveryMode: "online",
  platform: "atg",
};

/** "How bidding on ATG works": the same text as the sale page's format popover, opened from the panel. */
export function AtgHowItWorks() {
  return (
    <Popover>
      <PopoverTrigger asChild>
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
      </PopoverTrigger>
      <PopoverContent align="start" className="z-50 w-[min(360px,calc(100vw-2rem))] p-4 shadow-xl">
        <ExplainerPanel context={ATG_EXPLAINER_CONTEXT} />
      </PopoverContent>
    </Popover>
  );
}
