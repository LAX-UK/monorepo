"use client";

import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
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
  {
    ssr: false,
    loading: () => <output className="block text-lax-13 leading-5 text-lax-muted">Loading</output>,
  },
);

/** A sale run on the partner platform is an online sale; the platform picks the popover's text. */
const ATG_EXPLAINER_CONTEXT: SaleFormatExplainerContext = {
  deliveryMode: "online",
  platform: "atg",
};

/** The link under the panel ("How bidding on ATG works", worded by the server) that opens the explainer. */
export function AtgHowItWorks({ label }: { label: string }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={cn(
            // A text link that opens a popover: no fill in any state (open, hover, pressed) and
            // no press scale, so it reads as the link it is.
            "h-auto min-h-0 w-fit p-0 in-data-[lax-density=client]:px-0 hover:bg-transparent active:bg-transparent data-[state=open]:bg-transparent active:animate-none!",
            LOT_TEXT_LINK,
          )}
        >
          {label}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-50 w-[min(360px,calc(100vw-2rem))] p-4 shadow-xl">
        <ExplainerPanel context={ATG_EXPLAINER_CONTEXT} />
      </PopoverContent>
    </Popover>
  );
}
