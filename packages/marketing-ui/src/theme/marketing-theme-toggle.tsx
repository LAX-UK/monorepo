"use client";

import { cn } from "@auction/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { type MarketingHeaderTone, headerChromeIconClass } from "../header/header-chrome-tone.js";
import { MarketingChromeIconButton } from "../header/marketing-chrome-icon-button.js";
import { MarketingMoonIcon, MarketingSunIcon } from "../marketing-icons.js";
import { revealThemeFromToggle } from "../motion/theme-view-transition.js";
import { applyLaxTheme } from "./lax-theme.js";

function readDomDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

export type MarketingThemeToggleProps = {
  headerTone?: MarketingHeaderTone;
};

/**
 * The LAX theme switch: the shared circular reveal from the toggle's centre
 * (`revealThemeFromToggle`, the same code as LAX Bid), and the choice stored by `applyLaxTheme`.
 * Switches at once without View Transitions support or under reduced motion.
 */
export function MarketingThemeToggle({ headerTone = "on-light" }: MarketingThemeToggleProps) {
  const [isDark, setIsDark] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setIsDark(readDomDark());
    const root = document.documentElement;
    const observer = new MutationObserver(() => setIsDark(readDomDark()));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const toggle = useCallback(() => {
    const next = !readDomDark();
    revealThemeFromToggle(buttonRef.current, () => {
      applyLaxTheme(next ? "dark" : "light");
      setIsDark(next);
    });
  }, []);

  return (
    <MarketingChromeIconButton
      ref={buttonRef}
      label={isDark ? "Switch to light theme" : "Switch to dark theme"}
      onClick={toggle}
      aria-pressed={isDark}
      className={cn(
        "transition-[color,background-color] duration-[var(--lax-motion-hover)] ease-[var(--lax-ease-out)] motion-reduce:transition-none",
        headerChromeIconClass(headerTone),
      )}
    >
      {isDark ? <MarketingSunIcon /> : <MarketingMoonIcon />}
    </MarketingChromeIconButton>
  );
}
