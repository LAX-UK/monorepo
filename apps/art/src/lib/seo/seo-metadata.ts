export type SeoOverrides = { seoTitle?: string | null; seoDescription?: string | null };

export const META_DESCRIPTION_MAX_LENGTH = 160;

/**
 * A page's tab title. An override is used verbatim (`absolute`, so the root template adds nothing),
 * because imported legacy titles already carry their branding. Otherwise it is the page name, and
 * the root title template adds the product.
 */
export type SeoMetadataTitle = string | { absolute: string };

export function seoMetadataTitle(overrides: SeoOverrides, fallbackTitle: string): SeoMetadataTitle {
  const override = overrides.seoTitle?.trim();
  return override ? { absolute: override } : fallbackTitle;
}

export function seoMetadataDescription(
  overrides: SeoOverrides,
  fallback: string | null | undefined,
): string | undefined {
  const override = overrides.seoDescription?.trim();
  if (override) return override;
  const text = fallback?.replace(/\s+/g, " ").trim();
  return text ? truncateMetaDescription(text) : undefined;
}

export function truncateMetaDescription(text: string): string {
  if (text.length <= META_DESCRIPTION_MAX_LENGTH) return text;
  const cut = text.slice(0, META_DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:–-]+$/, "")}…`;
}
