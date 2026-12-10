import { cn } from "@auction/ui/lib/utils";
import { ArrowUpRight } from "lucide-react";

/**
 * The arrow after a link, button or chip that leaves lax.bid for a partner's site. It is
 * decoration: the words and the line under the button already say where it goes, and the link
 * opens in the same tab, so nothing is announced.
 */
export function OutboundMark({ className }: { className?: string }) {
  return <ArrowUpRight className={cn("size-3.5 shrink-0", className)} aria-hidden />;
}
