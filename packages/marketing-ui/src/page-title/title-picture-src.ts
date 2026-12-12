/**
 * The address rules of the title picture, kept apart from `media/default-media-src-resolver.ts`
 * on purpose. A module imported from two places is not folded into its one importer by the
 * bundler, so sharing the resolver with `MediaImage` made it a separate module in every route
 * that shows a media image, and those routes grew by hundreds of bytes for a page title they do
 * not draw. The rules are the same; `title-picture-src.test.ts` keeps the two in step.
 */
type Resolve = (src: string | null | undefined) => string | null;

function usable(value: string): boolean {
  if (value.startsWith("/") || value.startsWith("data:") || value.startsWith("blob:")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** The host's stored-URL rules first, then the same safety checks as the media image. */
export function titleSrcFrom(resolve: Resolve): Resolve {
  return (value) => {
    const trimmed = resolve(value)?.trim();
    return trimmed && usable(trimmed) ? trimmed : null;
  };
}

/** A source the host rewrote points at another origin the image optimiser does not allow. */
export function isRewrittenTitleSrc(original: string, resolved: string | null): boolean {
  return resolved !== null && resolved !== original.trim();
}
