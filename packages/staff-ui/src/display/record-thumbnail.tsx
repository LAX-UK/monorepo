import { cn } from "../lib/cn.js";
import { StaffPicture } from "./staff-picture.js";

/**
 * A record's picture as a 56px square beside its title (a facts card, a panel header). Without
 * a picture, or when it cannot load, the shared hatched placeholder stands in, never an empty box
 * or the browser's broken-image glyph.
 */
export function RecordThumbnail({
  src,
  title,
  className,
}: {
  src: string | null;
  /** The record's title, read for the placeholder. */
  title: string;
  className?: string;
}) {
  return (
    <StaffPicture
      src={src}
      alt=""
      title={title}
      decorative
      className={cn(
        "size-14 shrink-0 rounded-staff-sm border border-staff-line bg-staff-sunken",
        className,
      )}
      imgClassName="object-cover"
    />
  );
}
