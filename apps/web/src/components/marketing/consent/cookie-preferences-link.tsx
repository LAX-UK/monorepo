"use client";

import { useConsent } from "@/lib/analytics/consent/context";
import { FOCUS_RING } from "@/lib/marketing/chrome";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";

type Props = {
  className?: string;
  /**
   * `"link"` draws the button as a plain text link in whatever `className` says, so it can sit
   * beside anchors that share one link class (the compact footer). The default keeps its own look.
   */
  appearance?: "button" | "link";
};

/** Footer / legal area trigger to reopen the cookie settings dialog. */
export function CookiePreferencesLink({ className, appearance = "button" }: Props) {
  const { openPreferences } = useConsent();
  if (appearance === "link") {
    return (
      <Button
        type="button"
        variant="ghost"
        className={cn(
          // Takes the sibling link's text, colour and box; only the button's own resets are undone.
          "h-auto w-fit justify-start gap-0 px-0 in-data-[lax-density=client]:px-0 text-start [font-weight:inherit]! [font-size:inherit]! [line-height:inherit]! text-inherit! hover:bg-transparent active:bg-transparent hover:text-on-surface!",
          className,
        )}
        onClick={openPreferences}
      >
        Cookie settings
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(
        "inline-flex h-auto w-fit px-0 in-data-[lax-density=client]:px-0 items-center justify-start text-left font-footer-links text-on-surface/90 transition-colors hover:bg-transparent hover:text-link",
        FOCUS_RING,
        className,
      )}
      onClick={openPreferences}
    >
      Cookie settings
    </Button>
  );
}
