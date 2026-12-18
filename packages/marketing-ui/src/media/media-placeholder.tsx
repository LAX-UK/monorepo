/**
 * The hatched media placeholder, at its marketing home. The implementation stays in `@auction/ui`
 * (`@auction/marketing-ui` depends on it, so the reverse re-export would be a cycle); this is the
 * path new code imports.
 */
export { MediaPlaceholder } from "@auction/ui/components/media-placeholder";
export type { MediaPlaceholderProps } from "@auction/ui/components/media-placeholder";
