import { resolveMediaSrc } from "@/lib/media/resolve-media-src";
import type { ResolvedPageCover } from "@auction/domain";

/** A cover credit line: the lot it shows, linked to its page. */
export type PageTitleCredit = { text: string; href: string };

/** What a page title draws: a picture look with its picture, or the plain title. */
export type PageTitleCover =
  | { look: "plain" }
  | {
      look: "photo" | "object";
      /** An address the browser can load, never a bare storage key. */
      src: string;
      alt: string;
      credit: PageTitleCredit | null;
    };

export const PLAIN_COVER: PageTitleCover = { look: "plain" };

/**
 * Turns the cover rule's answer into what the shared page title draws. A picture the site cannot
 * address (no media host configured) is a plain title, never a broken frame. The picture's
 * description falls back to the credit line, which names the work, and then to empty (a photo that
 * is mood behind the title).
 */
export function toPageTitleCover(
  resolved: ResolvedPageCover,
  resolveSrc: (key: string) => string | null = resolveMediaSrc,
): PageTitleCover {
  if (resolved.look === "plain") return PLAIN_COVER;
  const src = resolveSrc(resolved.image.key);
  if (!src) return PLAIN_COVER;
  return {
    look: resolved.look,
    src,
    alt: resolved.alt ?? resolved.credit?.text ?? "",
    credit: resolved.credit,
  };
}
