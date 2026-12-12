import { formatDate } from "@/lib/format-date";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import type { StatusPresentation } from "@auction/ui/lax/status-badge";
import type { PortalArtistArtworks, PortalArtistSales } from "../../ports/selling-gateway";
import { ARTWORK_SALE_STATUSES, presentArtworkSale } from "./selling-status-maps";

const ARTIST_SALE_CHANNELS: Record<string, string> = {
  shop_order: LAX_PRODUCT_NAMES.shop,
  third_party: "Sold outside lax",
};

export type ArtistArtworkVm = {
  artworkId: string;
  title: string;
  state: StatusPresentation;
};

export type ArtistSaleVm = {
  saleId: string;
  title: string;
  edition: string | null;
  soldOn: string | null;
  channel: string;
  salePricePence: number;
  feesPence: number | null;
  netPence: number | null;
  /** The artist's resale royalty applies to this sale. */
  resaleRoyalty: boolean;
};

export type ArtistPageVm = {
  artistName: string | null;
  artworks: ArtistArtworkVm[];
  sales: ArtistSaleVm[];
};

/**
 * The artist's own works and every recorded sale of them, whoever sold it. Fees and net are
 * known only where lax paid the artist, so the rest are left blank rather than guessed.
 */
export function buildArtistPage(
  artworks: PortalArtistArtworks | null,
  sales: PortalArtistSales | null,
): ArtistPageVm {
  return {
    artistName: artworks?.artist?.displayName ?? sales?.artist?.displayName ?? null,
    artworks: (artworks?.items ?? []).map((item) => ({
      artworkId: item.artworkId,
      title: item.title,
      state: Object.hasOwn(ARTWORK_SALE_STATUSES, item.saleState)
        ? presentArtworkSale(item.saleState)
        : { label: "Not listed", tone: "neutral" },
    })),
    sales: (sales?.items ?? []).map((sale) => ({
      saleId: sale.saleId,
      title: sale.artworkTitle,
      edition: sale.editionNumber != null ? `Edition ${sale.editionNumber}` : null,
      soldOn: sale.occurredAt ? formatDate(sale.occurredAt) : null,
      channel: ARTIST_SALE_CHANNELS[sale.channel] ?? "lax",
      salePricePence: sale.grossPence,
      feesPence: sale.feesPence,
      netPence: sale.netPence,
      resaleRoyalty: sale.arrApplicable === true,
    })),
  };
}
