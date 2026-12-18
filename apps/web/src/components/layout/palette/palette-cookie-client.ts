import {
  type PalettePinnedRef,
  parsePinnedCookie,
  serializePinnedCookie,
  togglePinned,
} from "@/components/layout/palette/pinned-store";
import {
  type PaletteEntityKind,
  type PaletteRecentRef,
  parseRecentsCookie,
  pushRecent,
  serializeRecentsCookie,
} from "@/components/layout/palette/recents-store";
import { readCookie } from "@auction/ui/lib/read-cookie";

// biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
const RECENTS_COOKIE = (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_palette_recents";
// biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
const PINNED_COOKIE = (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_palette_pinned";
const MAX_AGE_SEC = 60 * 60 * 24 * 90;
export const PALETTE_PINNED_CHANGE_EVENT = "lax:palette-pinned-change";

function readPaletteCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  return readCookie(document.cookie, name) || null;
}

function writeCookie(name: string, value: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${MAX_AGE_SEC}; SameSite=Lax`;
}

export function readPaletteRecents(): PaletteRecentRef[] {
  return parseRecentsCookie(readPaletteCookie(RECENTS_COOKIE));
}

export function pushPaletteRecent(entry: {
  kind: PaletteEntityKind;
  id: string;
  label: string;
  href: string;
}): void {
  const next = pushRecent(readPaletteRecents(), entry);
  writeCookie(RECENTS_COOKIE, serializeRecentsCookie(next));
}

export function readPalettePinned(): PalettePinnedRef[] {
  return parsePinnedCookie(readPaletteCookie(PINNED_COOKIE));
}

export function isPalettePinned(kind: PaletteEntityKind, id: string): boolean {
  return readPalettePinned().some((p) => p.kind === kind && p.id === id);
}

export function togglePalettePinned(entry: Omit<PalettePinnedRef, "pinnedAt">): boolean {
  const prev = readPalettePinned();
  const exists = prev.some((p) => p.kind === entry.kind && p.id === entry.id);
  const next = togglePinned(prev, entry);
  writeCookie(PINNED_COOKIE, serializePinnedCookie(next));
  window.dispatchEvent(new Event(PALETTE_PINNED_CHANGE_EVENT));
  return !exists;
}
