"use client";

import { readCssColor } from "@auction/ui/lib/read-css-color";
import type { AppearanceOptions } from "@stripe/connect-js/pure";
import { useEffect, useState } from "react";

function buildAppearance(): AppearanceOptions {
  const isDark =
    typeof document !== "undefined" && document.documentElement.classList.contains("dark");

  return {
    overlays: "dialog",
    variables: {
      colorPrimary: readCssColor("--color-primary", isDark ? "#f2f1df" : "#000000"),
      colorBackground: readCssColor(
        isDark ? "--color-surface-container" : "--color-page-bg",
        isDark ? "#1a1614" : "#ffffff",
      ),
      colorText: readCssColor("--color-on-surface", isDark ? "#f2f1df" : "#1a1614"),
      colorDanger: readCssColor("--color-error", "#b3261e"),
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
