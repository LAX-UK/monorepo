"use client";

import { ShopMediaImage } from "@/components/media/shop-media-image";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
import { MarketingCheckIcon } from "@auction/marketing-ui";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { DrawerPanel } from "@auction/ui/lax/drawer-panel";
import Link from "next/link";

export type BasketAddedItem = {
  title: string;
  artistName: string;
  imageUrl: string | null;
  editionLine: string | null;
  priceLabel: string;
  /** The framing chosen with it, when there is one. */
  framingName?: string | null;
};

/**
 * Confirms an edition went into the basket: a small panel under the header (non-modal, so the
 * page stays usable), naming the item, with "View basket" and "Continue shopping". Escape, a click
 * elsewhere or "Continue shopping" closes it.
 */
export function BasketAddedPanel({
  open,
  onOpenChange,
  item,
  onClosed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: BasketAddedItem;
  /** Where focus goes when the panel closes. */
  onClosed: () => void;
}) {
  return (
    <DrawerPanel
      open={open}
      onOpenChange={onOpenChange}
      modal={false}
      title={
        <span className="shop-added-panel__heading">
          <MarketingCheckIcon className="shop-added-panel__tick" />
          <span>Added to your basket</span>
        </span>
      }
      description={
        <span className="sr-only">
          {item.title} by {item.artistName}, {item.priceLabel}.
        </span>
      }
      closeLabel="Close"
      bodyLabel="Added to your basket"
      contentProps={{
        onCloseAutoFocus: (event) => {
          event.preventDefault();
          onClosed();
        },
      }}
      footer={
        <div className="shop-added-panel__actions">
          <ButtonLink variant="primary" Link={Link} href="/basket" className="w-full">
            View basket
          </ButtonLink>
          <Button type="button" className="w-full" onClick={() => onOpenChange(false)}>
            Continue shopping
          </Button>
        </div>
      }
    >
      <div className="shop-added-panel__item">
        <div className="shop-added-panel__thumb">
          <ShopMediaImage
            src={item.imageUrl}
            // alt: thumbnail beside the item's printed title and price
            alt=""
            label={SHOP_MEDIA_LABELS.artwork}
            sizes="4.5rem"
            className="absolute inset-0 size-full"
            imgClassName="object-contain"
          />
        </div>
        <div className="shop-added-panel__text">
          <p className="shop-added-panel__item-title">{item.title}</p>
          <p className="shop-added-panel__meta">{item.artistName}</p>
          {item.editionLine ? <p className="shop-added-panel__meta">{item.editionLine}</p> : null}
          {item.framingName ? (
            <p className="shop-added-panel__meta">With {item.framingName.toLowerCase()}</p>
          ) : null}
        </div>
        <p className="shop-added-panel__price">{item.priceLabel}</p>
      </div>
    </DrawerPanel>
  );
}
