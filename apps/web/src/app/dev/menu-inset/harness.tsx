"use client";

import {
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@auction/ui/components/dropdown-menu";
import { LaxDensityProvider } from "@auction/ui/lax";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
  itemClass,
} from "@auction/ui/lax/menu";
import { cn } from "@auction/ui/lib/utils";
import { useEffect, useState } from "react";

// The class lists before the fix: a plain pl-8 only.
const BEFORE_CHECK = cn(itemClass, "pl-8 [&>span>span>svg]:size-4");
const BEFORE_RADIO = cn(itemClass, "pl-8 [&>span>span>svg]:size-2 [&>span>span>svg]:fill-current");

export function MenuInsetHarness() {
  const [ready, setReady] = useState(false);
  const [density, setDensity] = useState<"staff" | "client">("staff");
  const [before, setBefore] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setDensity(params.get("density") === "client" ? "client" : "staff");
    setBefore(params.get("variant") === "before");
    const scheme = params.get("scheme") === "dark" ? "dark" : "light";
    for (const el of [document.documentElement, document.body]) {
      el.setAttribute("data-lax-scheme", scheme);
      el.style.colorScheme = scheme;
    }
    document.documentElement.classList.toggle("dark", scheme === "dark");
    setReady(true);
  }, []);
  if (!ready) return null;
  return (
    <div data-lax-density={density} className="min-h-dvh bg-lax-raised p-6 text-lax-fg">
      <LaxDensityProvider density={density}>
        <Menu defaultOpen>
          <MenuTrigger className="rounded border px-3 py-2">Open</MenuTrigger>
          <MenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
            <MenuItem>Plain item</MenuItem>
            {before ? (
              <>
                <DropdownMenuCheckboxItem className={BEFORE_CHECK} checked>
                  Show lot numbers
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem className={BEFORE_CHECK} checked={false}>
                  Show estimates
                </DropdownMenuCheckboxItem>
                <DropdownMenuRadioGroup value="a">
                  <DropdownMenuRadioItem className={BEFORE_RADIO} value="a">
                    Comfortable
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem className={BEFORE_RADIO} value="b">
                    Compact
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </>
            ) : (
              <>
                <MenuCheckboxItem checked>Show lot numbers</MenuCheckboxItem>
                <MenuCheckboxItem checked={false}>Show estimates</MenuCheckboxItem>
                <MenuRadioGroup value="a">
                  <MenuRadioItem value="a">Comfortable</MenuRadioItem>
                  <MenuRadioItem value="b">Compact</MenuRadioItem>
                </MenuRadioGroup>
              </>
            )}
          </MenuContent>
        </Menu>
      </LaxDensityProvider>
    </div>
  );
}
