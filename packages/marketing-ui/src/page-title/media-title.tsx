import { cn } from "@auction/ui";
import { MediaImage } from "../media/media-image.js";
import { TitleChip } from "./title-chip.js";
import type { TitleTextContent } from "./title-text.js";

/*
 * Figma "Page titel" (875:19061). Scrim and on-media text read CSS variables with fallbacks so
 * products without the tokens still get Figma's 60% black scrim and white type.
 */
const MEDIA_SCRIM = "bg-[var(--color-scrim-page-title,rgb(0_0_0/0.6))]";
const MEDIA_TEXT = "text-[color:var(--color-hero-foreground,#fff)]";

/**
 * The legacy media band: a 60% scrim with a 4px blur, shown with the hatched frame if the picture
 * cannot load. Kept for lax.art's exhibition and story pages and Bid's artist page until their
 * band is checked against Figma; new pages use the `photo` or `object` look.
 */
export function MediaTitle({
  image,
  priority,
  content,
  className,
}: {
  image: { src: string; alt?: string | undefined };
  priority?: boolean | undefined;
  content: TitleTextContent;
  className?: string | undefined;
}) {
  const { title, breadcrumb, eyebrow, subtitle, chip, meta, actions } = content;
  const lines = meta?.filter((line) => line.trim()) ?? [];
  return (
    <header
      className={cn(
        "relative isolate flex min-h-[400px] flex-col items-center justify-center gap-6 overflow-hidden px-4 py-8 text-center sm:gap-8 lg:min-h-[500px]",
        MEDIA_TEXT,
        className,
      )}
      data-variant="media"
    >
      <MediaImage
        src={image.src}
        alt={image.alt ?? ""}
        priority={priority}
        sizes="100vw"
        className="absolute inset-0 -z-20 size-full"
        imgClassName="object-cover"
      />
      <div aria-hidden className={cn("absolute inset-0 -z-10 backdrop-blur-[4px]", MEDIA_SCRIM)} />
      {breadcrumb ? <div className="font-body text-xs leading-5">{breadcrumb}</div> : null}
      {eyebrow ? <p className="max-w-[570px] font-label text-sm leading-5">{eyebrow}</p> : null}
      <h1 className="max-w-[800px] text-balance font-headline text-[length:var(--text-display-lg)] font-semibold leading-[1.2]">
        {title}
      </h1>
      {subtitle ? (
        <p className="max-w-[600px] font-body text-base leading-6 sm:text-xl sm:leading-7">
          {subtitle}
        </p>
      ) : null}
      {lines.length > 0 ? (
        <div className="flex max-w-[600px] flex-col gap-1 font-body text-sm leading-6 sm:text-base">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {chip ? <TitleChip chip={chip} onMedia /> : null}
      {actions}
    </header>
  );
}
