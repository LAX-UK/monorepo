import { MediaImage } from "@/components/ui/media-image";

type Props = {
  src: string;
  alt: string;
  sizes: string;
};

/**
 * A work of the artist, for a profile with no portrait: shown whole on the shared work mat, inset
 * as on the directory card and the Artists menu. Fills the hero's picture frame; like a portrait,
 * the frame collapses if the `<img>` fails to load.
 */
export function ArtistWorkMat({ src, alt, sizes }: Props) {
  return (
    <div className="marketing-work-mat absolute inset-0 p-[7%]">
      <span className="relative block size-full">
        <MediaImage
          src={src}
          alt={alt}
          label="Artwork"
          sizes={sizes}
          className="size-full"
          imgClassName="size-full object-contain"
        />
      </span>
    </div>
  );
}
