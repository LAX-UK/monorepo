import { MediaPlaceholder } from "@auction/ui/components/media-placeholder";

export type MediaLoadingPictureProps = {
  /** Names the picture for assistive tech, as "<title> placeholder". */
  title: string;
};

/**
 * A picture frame in its loading state: the hatched placeholder with the shimmer, exactly what
 * `MediaImage` shows while its file is on the way. It makes no request, so a specimen sheet can
 * show the state without a network and without the picture ever resolving into another state.
 */
export function MediaLoadingPicture({ title }: MediaLoadingPictureProps) {
  return (
    <div className="relative size-full">
      <MediaPlaceholder fill loading title={title} />
    </div>
  );
}
