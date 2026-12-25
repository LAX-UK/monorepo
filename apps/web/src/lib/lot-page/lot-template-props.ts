import {
  type LotDetailsView,
  buildLotDetails,
  buildLotViewing,
  lotFactsLine,
} from "@/lib/lot-page/lot-details";
import { lotImageAlts } from "@/lib/lot-page/lot-image-alts";
import { lotMediaPlan } from "@/lib/lot-page/lot-media-plan";
import type { LotViewerView } from "@/lib/lot-page/lot-viewer";
import { lotViewerCaption } from "@/lib/lot-page/lot-viewer-caption";
import type { RoomContext } from "@/lib/lot-page/room-strip";
import type { LotPageLot, LotPageViewSource } from "@/lib/lot-page/use-lot-page-view";
import { lotBuyerPremiumCopy, termsBuyerPremiumCopy } from "@/lib/lot/buyer-premium-copy";
import { toImageSlides } from "@/lib/media/image-slides";
import { salePath } from "@/lib/seo/url";
import {
  type BuyersPremiumTerms,
  DEFAULT_LOT_MEDIA_TREATMENT,
  type LotMediaTreatment,
} from "@auction/domain";
import type { ImageSlide, ViewerCaption } from "@auction/marketing-ui/artwork-viewer";
import { FACE_CAPTIONS } from "@auction/marketing-ui/face-captions";
import type { Lot, NamedGalleryImage, PublicLotView, Sale, WithSaleZone } from "@auction/types";
import { toGalleryImages } from "@auction/types";

type SalePick =
  | (Pick<Sale, "status" | "deliveryMode"> & Partial<Pick<Sale, "allowOnlineBidsBeforeGoLive">>)
  | null;

/** What the lot template draws, minus the bid entry (which the page supplies as an element). */
export type LotTemplateData = {
  source: LotPageViewSource;
  lot: {
    id: string;
    title: string;
    lotNumber: number | null;
    images: NamedGalleryImage[];
    /** The same pictures as the viewer draws them, built on the server (fitted copy and original). */
    slides: ImageSlide[];
    path: string;
    shareUrl: string;
  };
  artist: { id: string; name: string; href: string; lifespan: string | null } | null;
  factsLine: string | null;
  /** What the full-screen viewer says under the work; the same wherever the viewer opens. */
  viewerCaption: ViewerCaption;
  details: LotDetailsView;
  /** The premium the lot charges, in words ("15% up to £500,000, then 10% on the part above"); null when not for sale. */
  premiumTerms: string | null;
  /** The storage terms at the place the work waits, in words; null when none are set or not for sale. */
  storageTerms: string | null;
  sale: { href: string; label: string };
  initialWatching: boolean;
  /** How the lot's department presents its pictures. */
  media: LotMediaTreatment;
};

export type LotTemplateInput = {
  auction: WithSaleZone<Lot | PublicLotView>;
  lotPath: string;
  shareUrl: string;
  saleLifecycle: SalePick;
  parentSale: { id: string; title: string } | null;
  signedIn: boolean;
  watching: boolean;
  artist: LotTemplateData["artist"];
  documents: Array<{ label: string; href: string }>;
  /** The premium terms the lot charges (catalogue terms, not bid state). */
  buyersPremium: BuyersPremiumTerms | null;
  /** The storage terms in force where the work waits, as one sentence; null when none are set. */
  storageTerms?: string | null;
  viewer: LotViewerView | null;
  /** Left out, the lot is shown as a wall work. */
  media?: LotMediaTreatment;
  /**
   * A lot run on ATG: LAX shows none of its charges (premium, storage) until the page can state
   * them with ATG's own surcharge, so they never disagree with what ATG charges.
   */
  chargesHidden?: boolean;
  /**
   * The lot's sale, for the viewing and saleroom card. Left out, or one with no venue or already
   * over, the card is left out.
   */
  viewingSale?: Sale | null;
  /** The sale's room, for the strip in the price box while it is live. */
  room?: RoomContext | null;
  /** The moment the page is drawn, for the viewing card's schedule. */
  now?: Date;
};

const NOT_FOR_SALE: ReadonlySet<Lot["status"]> = new Set(["voided", "cancelled"]);

/** The premium in words: the server's resolved terms when it sent them, else the lot's own. */
function premiumTermsOf(
  auction: WithSaleZone<Lot | PublicLotView>,
  buyersPremium: BuyersPremiumTerms | null,
): string | null {
  const copy = buyersPremium ? termsBuyerPremiumCopy(buyersPremium) : lotBuyerPremiumCopy(auction);
  return copy?.terms ?? null;
}

/**
 * The lot's catalogue facts for the page. Nothing bidding moves is copied (price, status, close,
 * winner, result, reserve met): the page is built from cached reads (CO-7), so those come only
 * from the live read in the browser.
 */
function pageLotOf(auction: WithSaleZone<Lot | PublicLotView>): LotPageLot {
  return {
    id: auction.id,
    auctionType: auction.auctionType,
    startingPrice: auction.startingPrice,
    minBidIncrement: auction.minBidIncrement,
    marketingDetails: auction.marketingDetails,
    startTime: new Date(auction.startTime).toISOString(),
    ...(auction.timeZone ? { timeZone: auction.timeZone } : {}),
    ...("hasReserve" in auction ? { hasReserve: auction.hasReserve } : {}),
  };
}

/** The details, with the viewing card when the lot's sale has a venue and is yet to end. */
function detailsOf(input: LotTemplateInput): LotDetailsView {
  const { auction } = input;
  const details = buildLotDetails({
    description: auction.description,
    marketingDetails: auction.marketingDetails,
    documents: input.documents,
  });
  const viewing = input.viewingSale
    ? buildLotViewing(input.viewingSale, auction.title, input.now)
    : null;
  return viewing ? { ...details, viewing } : details;
}

/** Maps the loaded lot page onto the template's inputs. Pure, so each mapping is a test. */
export function toLotTemplateData(input: LotTemplateInput): LotTemplateData {
  const { auction } = input;
  const media = input.media ?? DEFAULT_LOT_MEDIA_TREATMENT;
  const faces =
    lotMediaPlan(media.style, auction.images.length, { pairsTwoFaces: media.pairsTwoFaces })
      .layout === "faces";
  const images = toGalleryImages(
    auction.images,
    lotImageAlts(auction, input.artist?.name, faces ? FACE_CAPTIONS : undefined),
    auction.imageAssets,
  );
  return {
    source: {
      lot: pageLotOf(auction),
      sale: input.saleLifecycle,
      signedIn: input.signedIn,
      initialViewer: input.viewer,
      room: input.room ?? null,
    },
    lot: {
      id: auction.id,
      title: auction.title,
      lotNumber: auction.lotNumber,
      images,
      slides: toImageSlides(images),
      path: input.lotPath,
      shareUrl: input.shareUrl,
    },
    artist: input.artist,
    factsLine: lotFactsLine(auction),
    viewerCaption: lotViewerCaption({
      title: auction.title,
      artist: input.artist?.name,
      medium: auction.medium,
      dimensions: auction.dimensions,
    }),
    details: detailsOf(input),
    premiumTerms:
      NOT_FOR_SALE.has(auction.status) || input.chargesHidden
        ? null
        : premiumTermsOf(auction, input.buyersPremium),
    storageTerms:
      NOT_FOR_SALE.has(auction.status) || input.chargesHidden ? null : (input.storageTerms ?? null),
    sale: input.parentSale
      ? { href: salePath(input.parentSale), label: "Back to the sale" }
      : { href: "/search", label: "Search lots" },
    initialWatching: input.watching,
    media,
  };
}
