"use client";

import {
  PALETTE_OPEN_EVENT,
  clearPendingPaletteOpen,
  takePendingPaletteOpen,
} from "@/components/layout/command-palette-events";
import { PaletteResults } from "@/components/layout/palette/palette-results";
import { PaletteSearch } from "@/components/layout/palette/palette-search";
import { buildStaticPaletteSections } from "@/components/layout/palette/palette-static-sections";
import { buildVisiblePaletteSections } from "@/components/layout/palette/palette-visible-sections";
import type { PaletteItem, PaletteSource } from "@/components/layout/palette/types";
import { useDebouncedPaletteSearch } from "@/components/layout/palette/use-debounced-palette-search";
import type { SessionUser } from "@/lib/data/contracts";
import { useNavActivity } from "@/lib/marketing/nav-activity-context";
import { Command, CommandDialog } from "@auction/ui/components/command";
import { cn } from "@auction/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { pushPaletteRecent } from "./palette-cookie-client";

export type { PaletteItem, PaletteSection } from "@/components/layout/palette/types";

const NO_ASYNC_SOURCES: readonly PaletteSource[] = [];

type Props = {
  variant: "marketing" | "dashboard";
  sessionUser?: SessionUser | null;
};

export function CommandPalette({ variant, sessionUser = null }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const { sections: asyncSections, loading } = useDebouncedPaletteSearch(NO_ASYNC_SOURCES, query);

  const navActivity = useNavActivity();

  const staticSections = useMemo(
    () => buildStaticPaletteSections({ variant, query, sessionUser, navActivity }),
    [variant, query, sessionUser, navActivity],
  );

  const visibleSections = useMemo(
    () => buildVisiblePaletteSections(staticSections, asyncSections, query),
    [staticSections, asyncSections, query],
  );

  const close = useCallback(() => setOpen(false), []);

  const navigateTo = useCallback(
    (item: PaletteItem) => {
      pushPaletteRecent({
        kind: "route",
        id: item.id,
        href: item.href,
        label: item.label,
      });
      close();
      router.push(item.href);
    },
    [close, router],
  );

  useEffect(() => {
    const onPaletteOpen = () => {
      clearPendingPaletteOpen();
      setOpen(true);
    };
    window.addEventListener(PALETTE_OPEN_EVENT, onPaletteOpen);
    if (takePendingPaletteOpen()) setOpen(true);
    return () => window.removeEventListener(PALETTE_OPEN_EVENT, onPaletteOpen);
  }, []);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search Bid"
      description="Search pages and records"
      className={cn("max-w-lg")}
    >
      <Command shouldFilter={false} className="rounded-xl">
        <PaletteSearch value={query} onValueChange={setQuery} variant={variant} />
        <PaletteResults
          sections={visibleSections}
          query={query}
          loading={loading}
          listClassName="max-h-[min(50vh,24rem)]"
          onNavigate={navigateTo}
        />
      </Command>
    </CommandDialog>
  );
}
