"use client";

import type { SaleCloseView } from "@/lib/time/sale-close";
import { useSaleCloseLine } from "@auction/marketing-ui/cover/use-sale-close-line";
import { SaleCloseLineView } from "./sale-close-line-view";

/**
 * A sale's close line, kept current with the shared clock: days and hours, then minutes and
 * seconds in the final hour. It starts from the text the server drew, so hydration matches, and
 * tells the same state the server would. The icon is the clock, or the room while the sale runs
 * there.
 */
export function SaleCloseLine({
  close,
  className,
  showIcon = true,
}: {
  close: SaleCloseView;
  className?: string;
  showIcon?: boolean;
}) {
  const line = useSaleCloseLine(close.spec, close.text);
  // Before the clock is known the server's tone stands, so the line is not calm and then urgent.
  const tone = line?.tone ?? close.tone ?? "calm";
  return (
    <SaleCloseLineView
      text={line?.text ?? close.text}
      icon={line?.icon ?? close.icon}
      urgent={tone === "calm" ? null : { tone }}
      className={className}
      showIcon={showIcon}
    />
  );
}
