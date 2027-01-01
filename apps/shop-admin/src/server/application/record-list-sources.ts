import { parseDeliveryQuoteView } from "@/lib/delivery-quotes";
import type { EditorialEntityKind } from "@/lib/editorial-entity-forms";
import type {
  AdminArtistApplicationListResponse,
  AdminArtistList,
  AdminArtworkList,
  AdminDeliveryQuoteList,
  AdminDisputeList,
  AdminEnquiryListResponse,
  AdminLeadListResponse,
  AdminOrderList,
  AdminPartyList,
  AdminProductionTaskList,
  AdminRegisterAllList,
  AdminRegisterConflictList,
  AdminRegisterNewList,
  HelpAdminArticleRow,
  MerchandiseProductList,
} from "@auction/shop-contracts";
import {
  artistApplicationsList,
  parseArtistApplicationsState,
} from "../domain/artist-application.vm";
import { artistList } from "../domain/artist-list.vm";
import { artworkListApiQuery, parseArtworkListQuery } from "../domain/artwork-list.vm";
import {
  type EditorialListApiRow,
  editorialListPage,
  parseEditorialList,
  toEditorialListRow,
} from "../domain/editorial-list.vm";
import { enquiriesList, parseEnquiriesState } from "../domain/enquiry-inbox.vm";
import { helpArticlesApiPath, inView, parseHelpArticlesState } from "../domain/help-list.vm";
import { leadListApiQuery, parseLeadListQuery, sortByLastSeen } from "../domain/lead-list.vm";
import type { RawSearchParams } from "../domain/list-url-state";
import { merchandiseList } from "../domain/merchandise-list.vm";
import {
  orderListApiQuery,
  orderSortState,
  parseOrderListQuery,
  sortOrderRows,
} from "../domain/order-list.vm";
import { clientsList } from "../domain/people-lists.vm";
import { disputeOrderHref, disputesList, productionList } from "../domain/sales-lists.vm";
import {
  ZOHO_QUEUE_PATH,
  activeZohoTab,
  parseZohoQueueQuery,
  zohoQueueApiQuery,
} from "../domain/zoho-register.vm";
import { adminListPath } from "./admin-list-path";
import { fetchAdminJson } from "./load-admin-data";

/** The kind of record a page shows; a list only pages records of the kind it opens. */
export type RecordKind =
  | "order"
  | "artwork"
  | "artist"
  | "client"
  | "enquiry"
  | "application"
  | "product"
  | "question"
  | "exhibition"
  | "story"
  | "venue"
  | "page"
  | "lead"
  | "task"
  | "register";

export type RecordListSource = {
  /** The list's name in the breadcrumbs. */
  label: string;
  opens: RecordKind;
  recordHref: (id: string) => string;
  /** The ids of the rows the list shows for this query, in the order it shows them. */
  loadIds: (search: RawSearchParams) => Promise<readonly string[]>;
};

async function read<T>(path: string): Promise<T> {
  const result = await fetchAdminJson<T>(path);
  if (result.status !== "ok") throw new Error(`The list could not be read: ${result.status}`);
  return result.data;
}

/** A page of a cursor-paged list, read as its own page reads it. */
function readPage<T>(resource: string, cursor: string | undefined, query: Record<string, string>) {
  return read<T>(adminListPath(resource, { cursor, query }));
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

const underPath = (path: string) => (id: string) => `${path}/${encodeURIComponent(id)}`;

function editorialSource(
  kind: EditorialEntityKind,
  label: string,
  opens: RecordKind,
): RecordListSource {
  return {
    label,
    opens,
    recordHref: underPath(`/editorial/${kind}`),
    async loadIds(search) {
      const { items } = await read<{ items: EditorialListApiRow[] }>(`editorial/${kind}`);
      const rows = items.map((row) => toEditorialListRow(kind, row));
      return editorialListPage(kind, rows, parseEditorialList(kind, search)).items.map(
        (row) => row.id,
      );
    },
  };
}

/**
 * The lists a record can be opened from, keyed by their path. A new list with record pages is
 * one more entry here.
 */
export const RECORD_LIST_SOURCES: Readonly<Record<string, RecordListSource>> = {
  orders: {
    label: "Orders",
    opens: "order",
    recordHref: underPath("/orders"),
    async loadIds(search) {
      const query = parseOrderListQuery(search);
      const page = await readPage<AdminOrderList>("orders", query.cursor, orderListApiQuery(query));
      return sortOrderRows(page.items, orderSortState(query)).map((row) => row.orderId);
    },
  },
  "orders/delivery-quotes": {
    label: "Delivery quotes",
    opens: "order",
    recordHref: underPath("/orders"),
    async loadIds(search) {
      const view = parseDeliveryQuoteView(search.view);
      const list = await read<AdminDeliveryQuoteList>(`orders/delivery-quotes?view=${view}`);
      return unique(list.items.map((row) => row.orderId));
    },
  },
  disputes: {
    label: "Disputes",
    opens: "order",
    recordHref: (orderId) => disputeOrderHref({ orderId }),
    async loadIds(search) {
      const state = disputesList.parse(search);
      const page = await readPage<AdminDisputeList>(
        "disputes",
        state.cursor,
        disputesList.apiQuery(state),
      );
      // Two disputes on one order open the same page, so it is stepped through once.
      return unique(page.items.map((row) => row.orderId));
    },
  },
  artworks: {
    label: "Artworks",
    opens: "artwork",
    recordHref: underPath("/artworks"),
    async loadIds(search) {
      const query = parseArtworkListQuery(search);
      const page = await readPage<AdminArtworkList>(
        "artworks",
        query.cursor,
        artworkListApiQuery(query),
      );
      return page.items.map((row) => row.artworkId);
    },
  },
  artists: {
    label: "Artists",
    opens: "artist",
    recordHref: underPath("/artists"),
    async loadIds(search) {
      const state = artistList.parse(search);
      const page = await readPage<AdminArtistList>(
        "artists",
        state.cursor,
        artistList.apiQuery(state),
      );
      return page.items.map((row) => row.artistId);
    },
  },
  clients: {
    label: "Clients",
    opens: "client",
    recordHref: underPath("/clients"),
    async loadIds(search) {
      const state = clientsList.parse(search);
      const page = await readPage<AdminPartyList>(
        "clients",
        state.cursor,
        clientsList.apiQuery(state),
      );
      return page.items.map((row) => row.partyId);
    },
  },
  enquiries: {
    label: "Enquiries",
    opens: "enquiry",
    // Enquiry ids are only unique per kind, so the id here is "kind/id".
    recordHref: (ref) => `/enquiries/${ref}`,
    async loadIds(search) {
      const state = parseEnquiriesState(search);
      const page = await readPage<AdminEnquiryListResponse>(
        "enquiries",
        state.cursor,
        enquiriesList.apiQuery(state),
      );
      return page.items.map((row) => `${row.kind}/${row.id}`);
    },
  },
  "artist-applications": {
    label: "Artist applications",
    opens: "application",
    recordHref: underPath("/artist-applications"),
    async loadIds(search) {
      const state = parseArtistApplicationsState(search);
      const page = await readPage<AdminArtistApplicationListResponse>(
        "artist-applications",
        state.cursor,
        artistApplicationsList.apiQuery(state),
      );
      return page.items.map((row) => row.id);
    },
  },
  merchandise: {
    label: "Products",
    opens: "product",
    recordHref: underPath("/merchandise"),
    async loadIds(search) {
      const state = merchandiseList.parse(search);
      const page = await readPage<MerchandiseProductList>(
        "merchandise/products",
        state.cursor,
        merchandiseList.apiQuery(state),
      );
      return page.items.map((row) => row.productId);
    },
  },
  help: {
    label: "Help centre",
    opens: "question",
    recordHref: underPath("/help"),
    async loadIds(search) {
      const state = parseHelpArticlesState(search);
      const { items } = await read<{ items: HelpAdminArticleRow[] }>(helpArticlesApiPath(state));
      return inView(items, state.view).map((row) => row.id);
    },
  },
  "editorial/exhibitions": editorialSource("exhibitions", "Exhibitions", "exhibition"),
  "editorial/stories": editorialSource("stories", "Stories", "story"),
  "editorial/venues": editorialSource("venues", "Venues", "venue"),
  "editorial/pages": editorialSource("pages", "Pages", "page"),
  leads: {
    label: "Leads",
    opens: "lead",
    recordHref: underPath("/leads"),
    async loadIds(search) {
      const query = parseLeadListQuery(search);
      const page = await readPage<AdminLeadListResponse>(
        "leads",
        query.cursor,
        leadListApiQuery(query),
      );
      // The table opens newest seen first, whatever order the rows arrive in.
      return sortByLastSeen(page.items).map((row) => row.leadId);
    },
  },
  production: {
    label: "Production",
    opens: "task",
    recordHref: underPath("/production"),
    async loadIds(search) {
      const state = productionList.parse(search);
      const page = await readPage<AdminProductionTaskList>(
        "production/tasks",
        state.cursor,
        productionList.apiQuery(state),
      );
      return page.items.map((row) => row.taskId);
    },
  },
  // Keyed by the queue's route, the name the record link carries in `via=`.
  [ZOHO_QUEUE_PATH.slice(1)]: {
    label: "From Zoho",
    opens: "register",
    recordHref: underPath(ZOHO_QUEUE_PATH),
    async loadIds(search) {
      const query = parseZohoQueueQuery(search);
      const params = new URLSearchParams(zohoQueueApiQuery(query)).toString();
      const suffix = params ? `?${params}` : "";
      const tab = activeZohoTab(query);
      if (tab === "decisions") {
        const page = await read<AdminRegisterConflictList>(`artwork-register/conflicts${suffix}`);
        return unique(page.items.map((row) => row.artwork.registerId));
      }
      if (tab === "all") {
        const page = await read<AdminRegisterAllList>(`artwork-register/all${suffix}`);
        return page.items.map((row) => row.registerId);
      }
      if (tab === "new") {
        const page = await read<AdminRegisterNewList>(`artwork-register/new${suffix}`);
        return page.items.map((row) => row.registerId);
      }
      // The other tabs open no record from a queue, so there is nothing to step through.
      return [];
    },
  },
};
