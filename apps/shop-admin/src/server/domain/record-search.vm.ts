import {
  ADMIN_ORDER_SEARCH_MAX_LENGTH,
  ADMIN_WORK_LIST_SEARCH_MAX_LENGTH,
  ARTWORK_LIST_SEARCH_MAX_LENGTH,
  type AdminArtistListItem,
  type AdminArtworkListItem,
  type AdminEnquiryListItem,
  type AdminOrderList,
  type AdminPartyList,
  ENQUIRY_SEARCH_MAX_LENGTH,
} from "@auction/shop-contracts";
import { clientListScope } from "@auction/shop-domain";
import { ARTWORKS_CAPABILITIES, type AdminNavIcon, hasCapability } from "./admin-nav.vm";
import { artistHref, artworkCountLabel } from "./artist-list.vm";
import { ARTWORK_LIST_PATH } from "./artwork-list.vm";
import { clientPageHref } from "./client-record.vm";
import { ENQUIRY_TOPIC_LABELS, enquiryPath, enquirySenderName } from "./enquiry-inbox.vm";
import { orderBuyerName, orderNumber } from "./order-list.vm";

/** How many records each kind puts in the ⌘K results. */
export const RECORD_SEARCH_LIMIT = 5;

/** One record in the ⌘K results, naming only what its list page already shows. */
export type AdminRecordResult = {
  id: string;
  group: string;
  icon: AdminNavIcon;
  label: string;
  hint: string;
  href: string;
};

export type AdminRecordSearchOutcome = {
  records: AdminRecordResult[];
  /** At least one kind of record could not be searched. */
  incomplete: boolean;
};

/**
 * One kind of record ⌘K searches: who may search it (the same rule as its list), the list
 * endpoint that searches it, and how a row of that list reads as a result.
 */
export type RecordSearchSource = {
  allowed: (capabilities: readonly string[]) => boolean;
  path: (query: string) => string;
  results: (items: readonly unknown[]) => AdminRecordResult[];
};

function defineSource<Item>(source: {
  group: string;
  icon: AdminNavIcon;
  endpoint: string;
  searchMaxLength: number;
  allowed: RecordSearchSource["allowed"];
  result: (item: Item) => { id: string; label: string; hint: string; href: string };
}): RecordSearchSource {
  const { group, icon } = source;
  return {
    allowed: source.allowed,
    path: (query) => {
      const params = new URLSearchParams({
        q: query.slice(0, source.searchMaxLength),
        limit: String(RECORD_SEARCH_LIMIT),
      });
      return `${source.endpoint}?${params.toString()}`;
    },
    results: (items) =>
      (items as readonly Item[]).map((item) => {
        const result = source.result(item);
        return { ...result, id: `${source.endpoint}:${result.id}`, group, icon };
      }),
  };
}

/** In the order the results are listed. */
export const RECORD_SEARCH_SOURCES: readonly RecordSearchSource[] = [
  defineSource<AdminOrderList["items"][number]>({
    group: "Orders",
    icon: "orders",
    endpoint: "orders",
    searchMaxLength: ADMIN_ORDER_SEARCH_MAX_LENGTH,
    allowed: (held) => hasCapability(held, "order.read"),
    result: (order) => ({
      id: order.orderId,
      label: orderNumber(order.orderId, order.reference),
      hint: orderBuyerName(order),
      href: `/orders/${encodeURIComponent(order.orderId)}`,
    }),
  }),
  defineSource<AdminArtworkListItem>({
    group: "Artworks",
    icon: "artworks",
    endpoint: "artworks",
    searchMaxLength: ARTWORK_LIST_SEARCH_MAX_LENGTH,
    allowed: (held) => hasCapability(held, ARTWORKS_CAPABILITIES),
    result: (artwork) => ({
      id: artwork.artworkId,
      label: artwork.title,
      hint: artwork.artistName,
      href: `${ARTWORK_LIST_PATH}/${encodeURIComponent(artwork.artworkId)}`,
    }),
  }),
  defineSource<AdminArtistListItem>({
    group: "Artists",
    icon: "artists",
    endpoint: "artists",
    searchMaxLength: ARTWORK_LIST_SEARCH_MAX_LENGTH,
    allowed: (held) => hasCapability(held, "catalogue.read"),
    result: (artist) => ({
      id: artist.artistId,
      label: artist.displayName,
      hint: artist.discipline?.trim() || artworkCountLabel(artist.artworkCount ?? 0),
      href: artistHref(artist.artistId),
    }),
  }),
  defineSource<AdminPartyList["items"][number]>({
    group: "Clients",
    icon: "clients",
    endpoint: "clients",
    searchMaxLength: ADMIN_WORK_LIST_SEARCH_MAX_LENGTH,
    allowed: (held) => clientListScope(held) !== "none",
    result: (client) => ({
      id: client.partyId,
      label: client.displayName,
      hint: client.email ?? "",
      href: clientPageHref(client.partyId),
    }),
  }),
  defineSource<AdminEnquiryListItem>({
    group: "Enquiries",
    icon: "enquiries",
    endpoint: "enquiries",
    searchMaxLength: ENQUIRY_SEARCH_MAX_LENGTH,
    allowed: (held) => hasCapability(held, "enquiry.read"),
    result: (enquiry) => ({
      id: `${enquiry.kind}:${enquiry.id}`,
      label: enquirySenderName(enquiry.sender),
      hint: enquiry.artwork?.title ?? ENQUIRY_TOPIC_LABELS[enquiry.topic],
      href: enquiryPath(enquiry),
    }),
  }),
];
