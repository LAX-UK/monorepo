"use client";

import { cn } from "@auction/ui";
import { TooltipProvider } from "@auction/ui/lax/tooltip-primitives";
import {
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  useEffect,
  useState,
} from "react";
import type { MarketingHeaderTone } from "./header-chrome-tone.js";
import { headerChromeClassName, useHeaderChrome } from "./use-header-chrome.js";

/** What the header hands to its slots so they can read and drive the shared chrome state. */
export type MarketingHeaderState = {
  headerTone: MarketingHeaderTone;
  atTop: boolean;
  isTransparent: boolean;
  megaOpen: boolean;
  setMegaOpen: Dispatch<SetStateAction<boolean>>;
  menuOpen: boolean;
  setMenuOpen: Dispatch<SetStateAction<boolean>>;
  searchOpen: boolean;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  /** The `<header>` element, once mounted. */
  headerRef: RefObject<HTMLElement | null>;
};

export type MarketingHeaderProps = {
  /** `data-testid` of the `<header>` element. */
  testId: string;
  /** Product class on the `<header>` element, ahead of the shared surface classes. */
  className?: string;
  /** True when the first section is a full-bleed hero the header sits over until the page scrolls. */
  overHero?: boolean;
  /** Classes of the centred column that holds the top bar, the main row and the phone menu. */
  containerClassName: string;
  /** Classes of the main row. */
  rowClassName: string;
  /** The LAX top bar above the main row. */
  topBar: (state: MarketingHeaderState) => ReactNode;
  /** The main row: lockup, mega nav, search, account entry and menu button. */
  children: (state: MarketingHeaderState) => ReactNode;
  /** The phone menu / drawer, inside the column below the main row. */
  drawer: (state: MarketingHeaderState) => ReactNode;
  /**
   * Rows inside the `<header>` but outside the centred column, below it: full-bleed strips such as
   * an attention prompt or a page title.
   */
  belowContainer?: (state: MarketingHeaderState) => ReactNode;
  /** Extra `data-*` attributes on the `<header>`, for example a marker the stylesheet reads. */
  dataAttributes?: Readonly<Record<`data-${string}`, string>>;
  /** Rendered after the `<header>`, for example the bottom bar. */
  after?: (state: MarketingHeaderState) => ReactNode;
  /** When this value changes (for example the pathname), the menu and search close. */
  resetKey?: string;
  /** Called after `--header-height` changes. */
  onHeightChange?: (height: number) => void;
  /**
   * Wrap the header in a tooltip provider (400ms delay) for slots that show tooltips. Off by
   * default so a product whose header has none does not carry it.
   */
  tooltipProvider?: boolean;
};

/**
 * One public header for every product: owns the open/closed state, the transparent-over-hero
 * behaviour and the `<header>` shell, and leaves the pieces (top bar, mega nav, search, account
 * entry, drawer) to slots.
 */
export function MarketingHeader({
  testId,
  className,
  overHero = false,
  containerClassName,
  rowClassName,
  topBar,
  children,
  drawer,
  belowContainer,
  dataAttributes,
  after,
  resetKey,
  onHeightChange,
  tooltipProvider = false,
}: MarketingHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: close the overlays whenever resetKey changes
  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [resetKey]);

  const { isTransparent, atTop, headerTone, headerRef, attachHeader } = useHeaderChrome({
    transparent: overHero,
    overlayOpen: megaOpen || menuOpen || searchOpen,
    ...(onHeightChange ? { onHeightChange } : {}),
  });

  const state: MarketingHeaderState = {
    headerTone,
    atTop,
    isTransparent,
    megaOpen,
    setMegaOpen,
    menuOpen,
    setMenuOpen,
    searchOpen,
    setSearchOpen,
    headerRef,
  };

  const header = (
    <header
      ref={attachHeader}
      {...dataAttributes}
      data-testid={testId}
      data-chrome-variant={overHero ? "transparentUntilScroll" : "solid"}
      data-at-top={atTop ? "true" : "false"}
      data-header-tone={headerTone}
      className={cn(className, headerChromeClassName(isTransparent, megaOpen))}
    >
      <div className={containerClassName}>
        {topBar(state)}
        <div className={rowClassName}>{children(state)}</div>
        {drawer(state)}
      </div>
      {belowContainer?.(state)}
    </header>
  );

  return (
    <>
      {tooltipProvider ? <TooltipProvider delayDuration={400}>{header}</TooltipProvider> : header}
      {after?.(state)}
    </>
  );
}
