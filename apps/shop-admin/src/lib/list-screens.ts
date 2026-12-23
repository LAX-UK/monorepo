import type {
  ListLoadingColumn,
  ListLoadingControl,
  ListLoadingPhoneRow,
} from "@auction/staff-ui/server";

/**
 * What each LAX Admin list shows while it loads: the page's own title and description, its column
 * headers with the widths, alignment and breakpoints the table sets, and whether it has a primary
 * action, a summary strip or a checkbox column. `ListLoading` draws it, so the screen is already
 * the shape of the page and nothing moves when the rows arrive.
 *
 * The page's client component owns the real values. `list-screens.test.ts` reads each `source` and
 * fails when a title, description or column here drifts from it, so a changed list cannot leave
 * its loading screen behind. Server only: nothing here reaches a client bundle.
 */
export type ListScreen = {
  /** The list's component, under `src/components`, that this screen copies. */
  source: string;
  title: string;
  description: string;
  columns: readonly ListLoadingColumn[];
  /** The label of the primary action beside the title; the placeholder is as wide as the button. */
  action?: string;
  /** The controls after the search, when the list shows fewer than Filter and Display. */
  controls?: readonly ListLoadingControl[];
  /** The phone list's rows, when they stack more than a name and one fact. */
  phoneRow?: ListLoadingPhoneRow;
  /** How many metrics the summary strip shows. */
  metrics?: number;
  /** A checkbox column for bulk actions. */
  selectable?: true;
  /** Compact rows, for a list that does not set `defaultDensity: "comfortable"` as most do. */
  density?: "compact";
};

/** The `…` menu column `ListPage` adds after the page's own columns. */
const ROW_ACTIONS = { header: "Actions", width: "56px", headerHidden: true } as const;

export const LIST_SCREENS = {
  artists: {
    source: "artists/artist-list.client.tsx",
    title: "Artists",
    description:
      "Artists on lax art and lax shop. Open one to link their sign-in, edit their search listing, see their works or archive them.",
    columns: [
      "Name",
      { header: "Discipline", width: "22%" },
      { header: "Artworks", width: "112px", numeric: true },
      { header: "Status", width: "120px" },
      { header: "Added", width: "184px" },
      ROW_ACTIONS,
    ],
    action: "New artist",
    density: "compact",
    controls: ["display"],
    // The name and its web address, the discipline and the facts under them.
    phoneRow: { lines: 3 },
  },
  artworks: {
    source: "artworks/artwork-list.client.tsx",
    title: "Artworks",
    description:
      "Every artwork on lax shop and lax art, drafts and archived works included. Open one to edit its details, price, images and visibility.",
    columns: [
      { header: "Image", width: "64px" },
      "Title",
      { header: "Run", width: "168px", hideBelow: "lg" },
      { header: "Edition facts", width: "136px", hideBelow: "xl" },
      { header: "Edition price", width: "136px", numeric: true },
      { header: "Sold on", width: "112px", hideBelow: "xl" },
      { header: "Status", width: "120px" },
      { header: "Last changed", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
    action: "New artwork",
    selectable: true,
  },
  clients: {
    source: "clients/clients-list.client.tsx",
    title: "Clients",
    description: "Collectors and galleries, with their editions, orders, sale limits and payouts.",
    columns: [
      "Client",
      { header: "Type", width: "120px" },
      { header: "Editions owned", width: "144px", numeric: true, hideBelow: "md" },
      { header: "Paid orders", width: "128px", numeric: true, hideBelow: "lg" },
      { header: "Joined", width: "136px" },
      ROW_ACTIONS,
    ],
    controls: ["display"],
    phoneRow: { lines: 3, avatar: true },
  },
  orders: {
    source: "orders/order-list.client.tsx",
    title: "Orders",
    description:
      "Every Shop, lax art and gallery order, newest first. Open one to refund, update fulfilment or send it to production.",
    columns: [
      { header: "Order", width: "112px" },
      { header: "Status", width: "148px" },
      "Buyer",
      { header: "Sold in", width: "200px", hideBelow: "md" },
      { header: "Total", width: "112px", numeric: true },
      { header: "Created", width: "176px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
    metrics: 3,
    selectable: true,
  },
  fulfilment: {
    source: "orders/fulfilment-list.client.tsx",
    title: "Fulfilment",
    description:
      "What is still to be made, shipped or collected. Open a row to move its order on, add tracking or record possession.",
    columns: [
      { header: "Order", width: "128px" },
      { header: "Status", width: "184px" },
      "Buyer",
      { header: "Delivery", width: "232px", hideBelow: "md" },
      { header: "Last change", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
  },
  disputes: {
    source: "disputes/disputes-list.client.tsx",
    title: "Disputes",
    description:
      "Card disputes raised against an order, newest first. Open one to see the order it was raised on.",
    columns: [
      { header: "Order", width: "128px" },
      { header: "Status", width: "112px" },
      "Buyer",
      { header: "Amount", width: "128px", numeric: true },
      { header: "Opened", width: "184px" },
      ROW_ACTIONS,
    ],
    controls: ["display"],
  },
  leads: {
    source: "leads/lead-list.client.tsx",
    title: "Leads",
    description:
      "People who checked out or enquired without a lax account. A lead moves to Joined LAX when they open an account with the same email.",
    columns: [
      "Lead",
      { header: "Status", width: "168px" },
      { header: "Source", width: "152px", hideBelow: "xl" },
      { header: "Orders and enquiries", width: "160px" },
      { header: "CRM", width: "112px", hideBelow: "lg" },
      { header: "Last seen", width: "120px" },
      ROW_ACTIONS,
    ],
    metrics: 2,
    selectable: true,
  },
  staff: {
    source: "staff/staff-list.client.tsx",
    title: "Staff",
    description:
      "Everyone who can sign in to lax admin, their roles and when they were last active. Roles are managed in Bid admin.",
    columns: [
      "Staff member",
      { header: "Access", width: "152px" },
      { header: "Roles", width: "240px" },
      { header: "Last active", width: "184px", hideBelow: "md" },
      { header: "Added", width: "136px", hideBelow: "lg" },
    ],
  },
  payouts: {
    source: "payouts/payout-list.client.tsx",
    title: "Payouts",
    description:
      "Money owed to artists and owners after a sale. Mark a due payout paid once the transfer has left the bank.",
    columns: [
      "Payee",
      { header: "Status", width: "216px" },
      { header: "Amount", width: "128px", numeric: true },
      { header: "Source", width: "160px", hideBelow: "xl" },
      { header: "Due", width: "136px" },
      ROW_ACTIONS,
    ],
  },
  holds: {
    source: "sales/holds-list.client.tsx",
    title: "Stock holds",
    description:
      "Editions held back for a client. A hold ends on its own; release one early if the sale falls through.",
    columns: [
      "Edition",
      { header: "Status", width: "128px" },
      { header: "Held for", width: "24%" },
      { header: "Ends", width: "184px" },
      { header: "Created", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
    action: "New hold",
    controls: ["display"],
  },
  originalSales: {
    source: "sales/original-sales-list.client.tsx",
    title: "Original sales",
    description:
      "Sell the original of an artwork: reserve it, issue the buyer an invoice, and it is assigned once they pay.",
    columns: [
      "Artwork",
      { header: "Status", width: "136px" },
      { header: "Buyer", width: "26%", hideBelow: "md" },
      { header: "Price", width: "128px", numeric: true },
      { header: "Created", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
    action: "Reserve original",
    controls: ["display"],
  },
  thirdPartySales: {
    source: "sales/third-party-sales-list.client.tsx",
    title: "Third-party sales",
    description: "Sales made through partners outside the shop, and the fee approved for each.",
    columns: [
      "Edition",
      { header: "Status", width: "128px" },
      { header: "Buyer", width: "208px", hideBelow: "md" },
      { header: "Paid by buyer", width: "136px", numeric: true },
      { header: "Fee", width: "216px", hideBelow: "lg" },
      { header: "Created", width: "184px", hideBelow: "xl" },
      ROW_ACTIONS,
    ],
    action: "Record sale",
  },
  merchandise: {
    source: "merchandise/merchandise-list.client.tsx",
    title: "Products",
    description: "Merchandise sold on lax shop, with its variants, prices and stock.",
    columns: [
      "Product",
      { header: "Status", width: "128px" },
      { header: "Variants", width: "18%" },
      { header: "Price", width: "18%" },
      { header: "In stock", width: "104px" },
      ROW_ACTIONS,
    ],
    action: "New product",
    controls: ["display"],
  },
  saleRequests: {
    source: "requests/sale-requests-list.client.tsx",
    title: "Sale limit requests",
    description:
      "Owners asking to sell more editions than they are authorised for. Approve or decline each request; the owner sees the answer in lax account.",
    columns: [
      "Artwork",
      { header: "Status", width: "160px" },
      { header: "Owner", width: "28%" },
      { header: "Sent", width: "184px" },
      ROW_ACTIONS,
    ],
    controls: ["display"],
  },
  audit: {
    source: "audit/audit-log-list.client.tsx",
    title: "Audit log",
    description: "Who did what in lax admin, and when. Open an event to see exactly what changed.",
    columns: [
      "Action",
      { header: "Who", width: "264px" },
      { header: "Record", width: "192px", hideBelow: "md" },
      { header: "When", width: "184px" },
      ROW_ACTIONS,
    ],
  },
  helpArticles: {
    source: "help/help-articles-list.client.tsx",
    title: "Help centre",
    description: "Questions and answers shown on lax art, in the order readers see them.",
    columns: [
      "Question",
      { header: "Category", width: "22%" },
      { header: "Status", width: "128px" },
      { header: "Updated", width: "184px" },
      ROW_ACTIONS,
    ],
    action: "New question",
  },
  helpCategories: {
    source: "help/help-categories-list.client.tsx",
    title: "Help centre categories",
    description:
      "Questions are grouped by category on lax art, in this order. Only published categories appear.",
    columns: [
      "Category",
      { header: "Status", width: "128px" },
      { header: "Questions", width: "26%" },
      { header: "Updated", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
    action: "New category",
    controls: ["display"],
  },
  enquiries: {
    source: "enquiries/enquiries-list.client.tsx",
    title: "Enquiries",
    description:
      "Messages from lax art and questions about artworks. Pick one up, keep notes, and close it when it is dealt with.",
    columns: [
      "Sender",
      { header: "About", width: "26%" },
      { header: "Status", width: "136px" },
      { header: "Assigned to", width: "20%", hideBelow: "lg" },
      { header: "Received", width: "184px" },
      ROW_ACTIONS,
    ],
  },
  artistApplications: {
    source: "artist-applications/artist-applications-list.client.tsx",
    title: "Artist applications",
    description:
      "Artists applying to join the gallery from lax art. Pick one up, look at the work, and accept, decline or ask the artist for more.",
    columns: [
      "Artist",
      { header: "Reference", width: "136px", hideBelow: "md" },
      { header: "Works", width: "88px", numeric: true, hideBelow: "lg" },
      { header: "Status", width: "168px" },
      { header: "Reviewer", width: "18%", hideBelow: "lg" },
      { header: "Sent", width: "168px" },
      ROW_ACTIONS,
    ],
  },
  production: {
    source: "production/production-queue.client.tsx",
    title: "Production",
    description:
      "Made-to-order work for editions that have been sold but not yet produced. Send an item to production from its order.",
    columns: [
      "Task",
      { header: "Status", width: "200px" },
      { header: "Assignee", width: "24%" },
      { header: "Created", width: "184px", hideBelow: "lg" },
      ROW_ACTIONS,
    ],
  },
} as const satisfies Record<string, ListScreen>;

export type ListScreenId = keyof typeof LIST_SCREENS;
