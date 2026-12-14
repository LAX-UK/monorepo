import {
  readPalettePinned,
  readPaletteRecents,
} from "@/components/layout/palette/palette-cookie-client";
import { buildActionPaletteItems } from "@/components/layout/palette/sources/actions-source";
import { buildNavPaletteSections } from "@/components/layout/palette/sources/nav-source";
import type { PaletteSection } from "@/components/layout/palette/types";
import type { SessionUser } from "@/lib/data/contracts";
import type { NavActivity } from "@/lib/marketing/nav-activity";

type BuildStaticSectionsInput = {
  variant: "marketing" | "dashboard";
  query: string;
  sessionUser: SessionUser | null;
  /** What the public lists hold; the marketing palette lists only the live ones that do. */
  navActivity?: NavActivity;
};

export function buildStaticPaletteSections(input: BuildStaticSectionsInput): PaletteSection[] {
  const q = input.query.trim();
  const nav = buildNavPaletteSections(
    input.variant,
    input.query,
    input.sessionUser,
    true,
    input.navActivity,
  );

  const sections: PaletteSection[] = [];

  if (!q) {
    const pinned = readPalettePinned().map((entry) => ({
      id: `pinned-${entry.kind}-${entry.id}`,
      href: entry.href,
      label: entry.label,
      hint: "Pinned",
      kind: "recent" as const,
    }));
    if (pinned.length > 0) {
      sections.push({ id: "pinned", heading: "Pinned", items: pinned });
    }

    const recents = readPaletteRecents().map((entry) => ({
      id: `recent-${entry.kind}-${entry.id}`,
      href: entry.href,
      label: entry.label,
      hint: "Recent",
      kind: "recent" as const,
    }));
    if (recents.length > 0) {
      sections.push({ id: "recents", heading: "Recents", items: recents });
    }
  }

  sections.push(...nav);

  const actions = buildActionPaletteItems(input.query).map((item) => ({
    ...item,
    kind: "action" as const,
  }));
  if (actions.length > 0) {
    sections.push({ id: "actions", heading: "Actions", items: actions });
  }

  return sections;
}
