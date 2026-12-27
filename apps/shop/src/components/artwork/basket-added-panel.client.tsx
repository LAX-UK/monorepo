"use client";

import { ShopMediaImage } from "@/components/media/shop-media-image";
import { SHOP_MEDIA_LABELS } from "@/lib/media/shop-media-labels";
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
 * Confirms an edition went into the basket: a panel from the right edge (non-modal, so the page
 * stays usable), naming the item, with "View basket" and "Continue shopping". Escape, a click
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
      title="Added to your basket"
      description={
        <span className="sr-only">
          {item.title} by {item.artistName}, {item.priceLabel}.
        </span>
      }
      bodyLabel="Item added to your basket"
      closeLabel="Close"
      contentProps={{
        onCloseAutoFocus: (event) => {
          event.preventDefault();
          onClosed();
        },
      }}
      footer={
        <>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Continue shopping
          </Button>
          <ButtonLink variant="primary" Link={Link} href="/basket">
            View basket
          </ButtonLink>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <div className="relative size-18 flex-none overflow-hidden bg-lax-sunken">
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
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-medium [overflow-wrap:anywhere]">{item.title}</p>
          <p className="text-lax-muted">{item.artistName}</p>
          {item.editionLine ? <p className="text-lax-muted">{item.editionLine}</p> : null}
          {item.framingName ? (
            <p className="text-lax-muted">With {item.framingName.toLowerCase()}</p>
          ) : null}
        </div>
        <p className="font-semibold tabular-nums">{item.priceLabel}</p>
      </div>
    </DrawerPanel>
  );
}
