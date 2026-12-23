import type { GalleryPaymentMethod, GallerySaleStatus } from "@auction/shop-domain";

/** Where a gallery buyer takes the print from; the same collection options as an online order. */
export const GALLERY_SALE_FULFILMENTS = ["collect_new_cavendish", "collect_brunswick"] as const;
export type GallerySaleFulfilment = (typeof GALLERY_SALE_FULFILMENTS)[number];

export type RecordGallerySaleCommand = {
  /** The prints listing; LAX allocates the next print of it, as at checkout. */
  artworkId: string;
  /** What the buyer pays for the print, VAT included as on the Shop. */
  unitPricePence: number;
  /** The client the print is sold to; null for a walk-in buyer with no client record. */
  clientPartyId: string | null;
  /** Paid in full now (Sold), or not yet (the print is Reserved for the buyer). */
  paidInFull: boolean;
  /** Required when paid in full. */
  paymentMethod: GalleryPaymentMethod | null;
  paymentReference: string | null;
  fulfilment: GallerySaleFulfilment;
  actorSubjectId: string;
};

export type GallerySaleResult = {
  orderId: string;
  orderReference: string;
  status: GallerySaleStatus;
  /** The print LAX allocated, as staff and the buyer see it ("7/24"); null for an unnumbered run. */
  printLabel: string | null;
  editionNumber: number | null;
};

export type PayGallerySaleCommand = {
  orderId: string;
  paymentMethod: GalleryPaymentMethod;
  paymentReference: string | null;
  actorSubjectId: string;
};

export type CancelGallerySaleCommand = {
  orderId: string;
  actorSubjectId: string;
};

export interface GallerySaleWriter {
  recordSale(command: RecordGallerySaleCommand): Promise<GallerySaleResult>;
  /** Records the payment that completes a Reserved sale: the order is paid and the print Sold. */
  markPaidInFull(command: PayGallerySaleCommand): Promise<GallerySaleResult>;
  /** Cancels a Reserved sale: the print goes back on sale and the order is cancelled. */
  cancelReserved(command: CancelGallerySaleCommand): Promise<GallerySaleResult>;
}
