"use client";

import { useStaffCatalogueImage } from "@/components/artworks/staff-catalogue-image-provider.client";
import { StaffPicture, cn } from "@auction/staff-ui";

const SIZE = {
  sm: "size-10",
  md: "size-16",
  lg: "aspect-[4/3] w-full",
} as const;

/**
 * An artwork's primary image on staff pages, or the shared hatched placeholder when it has none or it cannot load. The
 * image is decorative here: the title beside it names the work.
 */
export function ArtworkThumbnail({
  url,
  size = "sm",
  className,
}: {
  url: string | null;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const src = useStaffCatalogueImage()(url);
  return (
    <StaffPicture
      src={src}
      alt=""
      decorative
      className={cn(
        "shrink-0 rounded-staff-sm border border-staff-line-subtle bg-staff-sunken",
        SIZE[size],
        className,
      )}
      imgClassName="object-cover"
    />
  );
}
