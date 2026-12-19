"use client";

import { stripeVariables } from "@auction/branding/stripe-appearance";
import { readCssColor } from "@auction/ui/lib/read-css-color";
import type { AppearanceOptions } from "@stripe/connect-js/pure";
import { useEffect, useState } from "react";

/** Bid's own accent in each scheme, used when `--color-primary` cannot be resolved. */
const BID_ACCENT_LIGHT = "#000000";
const BID_ACCENT_DARK = "#f2f1df";

function buildAppearance(): AppearanceOptions {
  const isDark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  // Each colour is read from the page. When a token cannot be resolved (it is unset, or the browser
  // cannot turn it into an opaque colour) the literal below is used instead. The primary falls
  // back to Bid's own accent, so Stripe still gets Bid's accent and not the kit's ink; the other
  // stand-ins are the kit's literals.
  const fallback = stripeVariables(isDark ? "dark" : "light");

  return {
    overlays: "dialog",
    variables: {
      colorPrimary: readCssColor("--color-primary", isDark ? BID_ACCENT_DARK : BID_ACCENT_LIGHT),
      colorBackground: readCssColor(
        isDark ? "--color-surface-container" : "--color-page-bg",
        fallback.colorBackground,
      ),
      colorText: readCssColor("--color-on-surface", fallback.colorText),
      colorDanger: readCssColor("--color-error", fallback.colorDanger),
      fontFamily: "var(--font-body, system-ui, sans-serif)",
      borderRadius: "8px",
    },
  };
}

/** Theme-aware Stripe Connect appearance derived from LAX CSS variables. */
export function useConnectAppearance(): AppearanceOptions {
  const [appearance, setAppearance] = useState<AppearanceOptions>(() => buildAppearance());

  useEffect(() => {
    const refresh = () => setAppearance(buildAppearance());
    refresh();

    const observer = new MutationObserver(refresh);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  return appearance;
}
