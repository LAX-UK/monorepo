import { countdownToneClass } from "@/lib/presenters/countdown-tone";
import type { SaleCloseView } from "@/lib/time/sale-close";
import type { SaleCloseLine } from "@auction/domain";
import { cn } from "@auction/ui/lib/utils";
import { Clock, Gavel } from "lucide-react";

const ICONS = { clock: Clock, room: Gavel } as const;

/**
 * How a close line looks: the icon, the words, and the urgent tone of a lot card in the final
 * hour. Drawn the same whether the words come from the server or from the ticking line, so the
 * line does not move when the clock takes over. The words carry the meaning; the tone only adds
 * to them.
 */
export function SaleCloseLineView({
  text,
  icon,
  tone = "calm",
  className,
  showIcon = true,
  wrap = false,
}: {
  text: string;
  icon: SaleCloseView["icon"];
  /** The close line's tone; anything but calm is urgent, as a lot card is in the final hour. */
  tone?: SaleCloseLine["tone"];
  className?: string | undefined;
  showIcon?: boolean;
  /** Let the words wrap onto a second line instead of being cut with an ellipsis. */
  wrap?: boolean;
}) {
  const Icon = ICONS[icon];
  const urgent = tone !== "calm";
  return (
    <span
      className={cn(
        "inline-flex min-w-0 gap-1.5 tabular-nums",
        wrap ? "items-start" : "items-center",
        urgent ? cn("font-medium", countdownToneClass(tone)) : null,
        className,
      )}
      data-urgent={urgent ? "true" : undefined}
    >
      {showIcon ? (
        <Icon
          aria-hidden="true"
          className={cn("size-3.5 shrink-0", wrap ? "mt-[3px]" : null)}
          strokeWidth={1.75}
        />
      ) : null}
      <span className={wrap ? undefined : "truncate"} suppressHydrationWarning>
        {text}
      </span>
    </span>
  );
}
