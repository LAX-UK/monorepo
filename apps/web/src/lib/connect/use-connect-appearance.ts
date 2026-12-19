"use client";

import { stripeVariables } from "@auction/branding/stripe-appearance";
import { readCssColor } from "@auction/ui/lib/read-css-color";
import type { AppearanceOptions } from "@stripe/connect-js/pure";
import { useEffect, useState } from "react";

function buildAppearance(): AppearanceOptions {
  const isDark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  // The tokens are read from the page as before; only the stand-ins for a token the page does not
  // define come from the kit's literals.
  const fallback = stripeVariables(isDark ? "dark" : "light");

  return {
    overlays: "dialog",
    variables: {
      colorPrimary: readCssColor("--color-primary", fallback.colorPrimary),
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
