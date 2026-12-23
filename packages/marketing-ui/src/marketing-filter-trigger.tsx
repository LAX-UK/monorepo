import { Button } from "@auction/ui/lax/button";
import { Count } from "@auction/ui/lax/count-badge";
import { SlidersHorizontal } from "lucide-react";
import { forwardRef } from "react";

export type MarketingFilterTriggerProps = {
  activeCount?: number;
  /** Visible text; "Filters" by default, "Filter and sort" where the sheet also sorts. */
  label?: string;
  className?: string;
} & Omit<React.ComponentPropsWithoutRef<"button">, "children">;

/**
 * The "Filters" control of the mobile marketing toolbars (pairs with MarketingFilterSheet): the
 * kit's secondary button, the same height as the rest of the row, with the kit count for the
 * filters applied.
 */
export const MarketingFilterTrigger = forwardRef<HTMLButtonElement, MarketingFilterTriggerProps>(
  function MarketingFilterTrigger(
    { activeCount = 0, label = "Filters", className, ...props },
    ref,
  ) {
    return (
      <Button
        ref={ref}
        type="button"
        icon={<SlidersHorizontal aria-hidden />}
        {...(className ? { className } : {})}
        {...props}
      >
        {label}
        {activeCount > 0 ? (
          <Count value={activeCount} tone="attention" label="active filters" />
        ) : null}
      </Button>
    );
  },
);
