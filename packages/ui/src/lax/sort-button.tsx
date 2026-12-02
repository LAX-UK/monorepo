import { ArrowUpDown } from "lucide-react";
import * as React from "react";
import { Button } from "./button.js";

/** The sort trigger: a secondary button naming the current order. `SortMenu` opens a menu from it. */
export const SortButton = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ComponentProps<typeof Button>, "icon" | "children"> & { label?: string | undefined }
>(function SortButton({ label, ...props }, ref) {
  return (
    <Button
      ref={ref}
      icon={<ArrowUpDown aria-hidden />}
      aria-label={`Sort: ${label ?? ""}`}
      {...props}
    >
      {label ?? "Sort"}
    </Button>
  );
});
