"use client";

import type { SellingTabVm } from "@/server/domain/selling/selling-routes";
import { PlainLink, TabNav } from "@auction/ui/lax";

/**
 * The tabs across the Selling pages. Each is a link (the pages are separate URLs) marked with
 * `aria-current="page"`, drawn by the kit's `TabNav` with its ink underline. The set is short and
 * fixed, so it scrolls sideways on a phone instead of folding into a menu.
 */
export function SellingTabs({ tabs }: { tabs: SellingTabVm[] }) {
  if (tabs.length === 0) return null;
  const active = tabs.find((tab) => tab.current);
  return (
    <TabNav
      label="Selling"
      overflow="scroll"
      Link={PlainLink}
      activeId={active?.tool ?? ""}
      items={tabs.map((tab) => ({ id: tab.tool, label: tab.label, href: tab.href }))}
    />
  );
}
