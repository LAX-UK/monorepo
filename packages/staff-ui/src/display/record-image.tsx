import { cn } from "../lib/cn.js";
import { StaffPicture } from "./staff-picture.js";

/**
 * A record's main picture in a panel or on a record page: the whole image, letterboxed in a 4:3
 * frame on the sunken fill, radius md with a hairline, so portrait and landscape works sit the
 * same way. The alt text names the record. With no picture (`src` null), or one that cannot load,
 * the frame shows the shared hatch with no label, the same size.
 */
export function RecordImage({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  return (
    <StaffPicture
      src={src}
      alt={alt}
      missingName="No picture yet"
      loading="eager"
      className={cn(
        "aspect-[4/3] w-full rounded-staff-md border border-staff-line bg-staff-sunken",
        className,
      )}
      imgClassName="object-contain"
    />
  );
}
