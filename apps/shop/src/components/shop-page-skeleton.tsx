import { PageSkeleton, type PageSkeletonVariant } from "@auction/ui/lax/page-skeleton";

export type ShopPageSkeletonVariant = "catalogue" | "detail" | "commerce";

type ShopPageSkeletonProps = {
  variant: ShopPageSkeletonVariant;
};

/** The kit's page skeleton for each of Shop's three page shapes, each with its own loading label. */
const KIT_VARIANT: Record<
  ShopPageSkeletonVariant,
  { variant: PageSkeletonVariant; label: string }
> = {
  catalogue: { variant: "grid", label: "Loading the catalogue" },
  detail: { variant: "detail", label: "Loading the page" },
  commerce: { variant: "split", label: "Loading your order" },
};

export function ShopPageSkeleton({ variant }: ShopPageSkeletonProps) {
  const { variant: kitVariant, label } = KIT_VARIANT[variant];
  return (
    <PageSkeleton
      variant={kitVariant}
      label={label}
      toolbar={variant === "catalogue"}
      baseColumns={2}
    />
  );
}
