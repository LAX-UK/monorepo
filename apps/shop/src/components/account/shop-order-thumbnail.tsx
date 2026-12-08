import { ShopMediaImage } from "@/components/media/shop-media-image";

/** Square artwork thumbnail for order rows and lines; decorative, the title carries the name. */
export function ShopOrderThumbnail({ src, size }: { src: string | null; size: 48 | 64 }) {
  return (
    <span className={`shop-order-thumb shop-order-thumb--${size}`} aria-hidden>
      <ShopMediaImage
        src={src}
        alt=""
        sizes={`${size}px`}
        className="size-full"
        imgClassName="object-contain"
      />
    </span>
  );
}
