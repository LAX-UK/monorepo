/** Pass-through resolver for absolute, root-relative, data:, and blob: URLs. */
export type MediaSrcResolver = (src: string | null | undefined) => string | null;

export const defaultMediaSrcResolver: MediaSrcResolver = (value) => {
  const src = value?.trim();
  if (!src) return null;
  if (/^(?:\/|data:|blob:)/.test(src)) return src;
  try {
    if (!/^https?:\/\//.test(src)) return null;
    // Called only for its throw on a malformed address (`URL.canParse` is missing in Safari 16.4).
    new URL(src);
    return src;
  } catch {
    return null;
  }
};

/** Runs a host app's stored-URL rules first, then the same safety checks as the default. */
export function mediaSrcResolverFrom(
  resolve: (src: string | null | undefined) => string | null,
): MediaSrcResolver {
  return (value) => defaultMediaSrcResolver(resolve(value));
}

/**
 * A source the resolver rewrote now points at another origin (the storefront that owns the
 * seed image), which Next's image optimiser has no allowlist entry for, so it loads as is.
 */
export function isRewrittenMediaSrc(original: string | null | undefined, resolved: string | null) {
  return resolved !== null && resolved !== original?.trim();
}
