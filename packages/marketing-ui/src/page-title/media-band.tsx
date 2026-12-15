import { cn } from "@auction/ui/lib/utils";
import { MediaImage } from "../media/media-image.js";
import { MEDIA_FRAME, MEDIA_SCRIM, TITLE_LOOKS } from "./title-look.js";
import { TitleText, type TitleTextContent } from "./title-text.js";

/**
 * The `media` look of the page title: a picture under a 60% scrim with a 4px blur. Kept apart
 * from the picture looks, like the plain title, so a page that only shows this band does not pull
 * the picture island into its bundle.
 */
export function MediaBand({
  image,
  priority,
  content,
  className,
}: {
  image: { src: string; alt: string };
  priority?: boolean | undefined;
  content: TitleTextContent;
  className?: string | undefined;
}) {
  const styles = TITLE_LOOKS.media;
  return (
    <header className={cn(styles.root, className)} data-variant="media">
      <MediaImage
        src={image.src}
        alt={image.alt}
        priority={priority}
        sizes="100vw"
        className={MEDIA_FRAME}
        imgClassName="object-cover"
      />
      <div aria-hidden className={MEDIA_SCRIM} />
      <TitleText content={content} styles={styles} chipOnMedia />
    </header>
  );
}
