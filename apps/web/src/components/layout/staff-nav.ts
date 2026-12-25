import type { AppShellNavItem } from "@/components/layout/app-shell-nav-item";
import { inboxNavCount } from "@/lib/admin/consignment-inbox/inbox-presenters";
import { dataRequestsNavCount } from "@/lib/admin/data-requests/data-requests.vm";
import { NAV_BADGE_TONE, queueBadgeTone } from "@/lib/admin/nav-badge-tone";
import { PAGE_PICTURES_PATH } from "@/lib/admin/page-covers/page-pictures-path";
import { STAFF_ACCESS_REVIEW_PATH } from "@/lib/admin/people/staff-access-review.vm";
import {
  type AdminNavCounts,
  EMPTY_ADMIN_NAV_COUNTS,
} from "@/lib/data/http/admin-nav-counts.types";
import { ADMIN_WORKS_PATH } from "@/lib/navigation/admin-path";
import { canOpenAdminRoute } from "@/lib/navigation/admin-route-access";
/**
 * Single source of truth for staff (platform + finance shell) sidebar navigation.
 * Grouped for accordion UI; flattened for command palette and legacy consumers.
 */
import {
  ACCOUNTING_QUEUE_READ_ACCESS,
  AML_REVIEW_ACCESS,
  ARTISTS_ACCESS,
  AUDIT_DOMAIN_EVENTS_ACCESS,
  BOOKS_CONNECTION_MANAGE_ACCESS,
  CATEGORIES_READ_ACCESS,
  COLLECTIONS_PAGE_ACCESS,
  COLLECTIONS_READ_ACCESS,
  CONDITION_REPORTS_READ_ACCESS,
  CONSIGNMENT_INBOX_READ_ACCESS,
  DATA_REQUESTS_MANAGE_ACCESS,
  DELIVERIES_READ_ACCESS,
  DIRECT_BANK_REFUND_READ_ACCESS,
  ENQUIRIES_ACCESS,
  FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
  FINANCE_ACCESS,
  INVITATIONS_ACCESS,
  LEGAL_ENTITY_BROWSE_ACCESS,
  LOTS_READ_ACCESS,
  LOT_FULFILMENT_ACCESS,
  ONBOARDING_QUEUES_ACCESS,
  PAGE_COVERS_READ_ACCESS,
  PLATFORM_ADMIN_ACCESS,
  PRIVATE_SALE_DEALS_READ_ACCESS,
  PURCHASE_PROBLEMS_ACCESS,
  SALEROOM_ACCESS,
  SALES_READ_ACCESS,
  SALE_CATALOG_READ_ACCESS,
  STAFF_ACCESS_REVIEW_ACCESS,
  STAFF_OVERVIEW_ACCESS,
  SUBMISSIONS_READ_ACCESS,
  USERS_DIRECTORY_ACCESS,
  VENUES_READ_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import type { NavBadgeTone } from "@/lib/shell/contracts";
import {
  type CapabilityRequirement,
  type StaffRoles,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import type { HomeQueueId } from "@auction/validators";
import {
  AlertTriangle,
  Banknote,
  Brush,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  FileLock2,
  Gauge,
  Gavel,
  Handshake,
  History,
  House,
  Images,
  Inbox,
  KeyRound,
  Landmark,
  Link2Off,
  ListChecks,
  ListTree,
  Mail,
  MapPin,
  MonitorPlay,
  MoreHorizontal,
  Package,
  PackageCheck,
  PackageX,
  PartyPopper,
  Plug,
  ScrollText,
  ServerCrash,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Truck,
  Upload,
  Users,
  WalletCards,
  Workflow,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

function exactOrNested(href: string) {
  return (pathname: string) => pathname === href || pathname.startsWith(`${href}/`);
}

export type StaffNavItemSpec = {
  id: string;
  href: string;
  label: string;
  icon: LucideIcon;
  badge?: number;
  badgeTone?: NavBadgeTone;
  match?: (pathname: string) => boolean;
  requirement: CapabilityRequirement;
  /**
   * Who the badge is for, when the page is open to more people than the work it counts (Finance
   * opens Collections for Storage but has no hand-over tabs). Others see the item without it.
   */
  badgeRequirement?: CapabilityRequirement;
};

function navBadge(
  count: number | null | undefined,
  tone: NavBadgeTone = "default",
): Pick<StaffNavItemSpec, "badge" | "badgeTone"> | Record<string, never> {
  // A count that could not be read draws no badge: never a 0, never a stale number.
  return typeof count === "number" && count > 0 ? { badge: count, badgeTone: tone } : {};
}

/**
 * A badge in the tone its Needs you row has: the one rule (`HOME_QUEUE_RULES`) for every queue the
 * menu counts, so the menu and Home always agree.
 */
function queueBadge(
  id: HomeQueueId,
  count: number | null | undefined,
  counts: AdminNavCounts,
): Pick<StaffNavItemSpec, "badge" | "badgeTone"> | Record<string, never> {
  return typeof count === "number" && count > 0
    ? { badge: count, badgeTone: queueBadgeTone(id, count, counts) }
    : {};
}

function dataRequestsBadge(
  counts: AdminNavCounts,
): Pick<StaffNavItemSpec, "badge" | "badgeTone"> | Record<string, never> {
  const badge = dataRequestsNavCount({
    dueSoon: counts.dataRequestsDueSoon,
    overdue: counts.dataRequestsOverdue,
  });
  return badge ? { badge: badge.count, badgeTone: NAV_BADGE_TONE[badge.tone] } : {};
}

export type StaffNavGroupSpec = {
  /** Stable id for accordion localStorage (e.g. lax.staffNav.open.catalog). */
  id: string;
  title: string;
  icon: LucideIcon;
  items: readonly StaffNavItemSpec[];
};

function filterNavItem(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  item: StaffNavItemSpec,
): boolean {
  return canOpenAdminRoute(role, staffRoles, item.href, item.requirement);
}

/** The item as this person sees it: without a badge counting work they cannot act on. */
function badgeFor(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  item: StaffNavItemSpec,
): StaffNavItemSpec {
  if (!item.badgeRequirement || userHasAccessTo(role, staffRoles, item.badgeRequirement)) {
    return item;
  }
  const { badge: _badge, badgeTone: _tone, ...rest } = item;
  return rest;
}

function filterGroups(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  groups: readonly StaffNavGroupSpec[],
): StaffNavGroupSpec[] {
  return groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((item) => filterNavItem(role, staffRoles, item))
        .map((item) => badgeFor(role, staffRoles, item)),
    }))
    .filter((g) => g.items.length > 0);
}

function buildStaffNavGroupSpecs(
  pendingSubmissionCount: number,
  pendingArtistCount = 0,
  navCounts: AdminNavCounts = EMPTY_ADMIN_NAV_COUNTS,
): readonly StaffNavGroupSpec[] {
  const submissions: StaffNavItemSpec = {
    id: "submissions",
    href: "/admin/submissions",
    label: "Submissions",
    icon: Upload,
    ...queueBadge("submissions", pendingSubmissionCount, navCounts),
    requirement: SUBMISSIONS_READ_ACCESS,
  };

  return [
    {
      id: "overview",
      title: "Overview",
      icon: Gauge,
      items: [
        {
          id: "home",
          href: "/admin",
          label: "Home",
          icon: Gauge,
          match: (pathname) => pathname === "/admin",
          requirement: STAFF_OVERVIEW_ACCESS,
        },
        {
          // Today's home content, on its own screen: the count is the open tasks assigned to
          // this person, red only when one is overdue.
          id: "works",
          href: ADMIN_WORKS_PATH,
          label: "Works",
          icon: ListChecks,
          match: exactOrNested(ADMIN_WORKS_PATH),
          requirement: STAFF_OVERVIEW_ACCESS,
          ...navBadge(
            navCounts.worksAssignedToYou,
            navCounts.worksOverdueForYou > 0 ? "danger" : "default",
          ),
        },
        {
          // A daily queue, so it sits in the top block: the count is the unanswered client
          // messages this person has.
          id: "inbox",
          href: "/admin/inbox",
          label: "Inbox",
          icon: Inbox,
          requirement: CONSIGNMENT_INBOX_READ_ACCESS,
          ...queueBadge("inbox", inboxNavCount(navCounts.inboxWaitingForYou), navCounts),
        },
      ],
    },
    {
      id: "catalog",
      title: "Catalogue",
      icon: Package,
      items: [
        {
          id: "sales",
          href: "/admin/sales",
          label: "Sales",
          icon: ScrollText,
          requirement: SALE_CATALOG_READ_ACCESS,
        },
        {
          id: "lots",
          href: "/admin/lots",
          label: "Lots",
          icon: Package,
          match: (pathname) => pathname === "/admin/lots" || pathname.startsWith("/admin/lots/"),
          requirement: LOTS_READ_ACCESS,
          ...queueBadge("withdrawals", navCounts.withdrawalsPending, navCounts),
        },
        submissions,
        {
          // Works sold by private treaty, from the offer to the seller's payout.
          id: "private-sales",
          href: "/admin/private-sales",
          label: "Private sales",
          icon: Handshake,
          match: exactOrNested("/admin/private-sales"),
          requirement: PRIVATE_SALE_DEALS_READ_ACCESS,
          ...queueBadge("private_sales", navCounts.privateSalesAttention, navCounts),
        },
        {
          id: "condition-reports",
          href: "/admin/condition-reports",
          label: "Condition reports",
          icon: ClipboardList,
          requirement: CONDITION_REPORTS_READ_ACCESS,
          ...queueBadge("condition_reports", navCounts.conditionReportsPending, navCounts),
        },
      ],
    },
    {
      id: "operations",
      title: "Operations",
      icon: Workflow,
      items: [
        {
          id: "saleroom",
          href: "/admin/saleroom",
          label: "Saleroom",
          icon: MonitorPlay,
          requirement: SALEROOM_ACCESS,
          ...(navCounts.telephoneBookingsPending > 0
            ? queueBadge("telephone_bookings", navCounts.telephoneBookingsPending, navCounts)
            : navBadge(navCounts.saleroomLiveCount, "live")),
        },
        {
          id: "event-rsvps",
          href: "/admin/event-rsvps",
          label: "Event RSVPs",
          icon: PartyPopper,
          match: (pathname) => pathname.startsWith("/admin/event-rsvps"),
          requirement: SALEROOM_ACCESS,
        },
        {
          id: "lot-fulfilment",
          href: "/admin/lot-fulfilment",
          label: "Lot fulfilment",
          icon: Truck,
          match: (pathname) => pathname.startsWith("/admin/lot-fulfilment"),
          requirement: LOT_FULFILMENT_ACCESS,
          ...queueBadge("lot_fulfilment", navCounts.lotFulfilmentPending, navCounts),
        },
        {
          id: "deliveries",
          href: "/admin/deliveries",
          label: "Deliveries",
          icon: PackageCheck,
          match: (pathname) => pathname.startsWith("/admin/deliveries"),
          requirement: DELIVERIES_READ_ACCESS,
          // Buyers waiting for a price (NAV-3); the same number as the Waiting for a price tab.
          ...queueBadge("deliveries", navCounts.deliveriesWaiting, navCounts),
        },
        {
          id: "collections",
          href: "/admin/collections",
          label: "Collections",
          icon: CalendarClock,
          match: (pathname) => pathname.startsWith("/admin/collections"),
          requirement: COLLECTIONS_PAGE_ACCESS,
          // Hand-overs are the desk tabs' work; Finance sees only the Storage tab.
          badgeRequirement: COLLECTIONS_READ_ACCESS,
          ...queueBadge("collections", navCounts.collectionsToHandOver, navCounts),
        },
        {
          id: "onboarding-issues",
          href: "/admin/onboarding-issues",
          label: "Onboarding issues",
          icon: AlertTriangle,
          match: (pathname) => pathname.startsWith("/admin/onboarding-issues"),
          requirement: ONBOARDING_QUEUES_ACCESS,
          ...queueBadge("onboarding_issues", navCounts.onboardingIssuesTotal, navCounts),
        },
        {
          id: "audit-log",
          href: "/admin/audit",
          label: "Audit log",
          icon: History,
          match: (pathname) => pathname.startsWith("/admin/audit"),
          requirement: AUDIT_DOMAIN_EVENTS_ACCESS,
        },
        {
          id: "failed-jobs",
          href: "/admin/failed-jobs",
          label: "Failed jobs",
          icon: ServerCrash,
          match: (pathname) => pathname.startsWith("/admin/failed-jobs"),
          requirement: FAILED_JOBS_ANY_SOURCE_READ_ACCESS,
          ...queueBadge("failed_jobs", navCounts.failedJobsNeedsReview, navCounts),
        },
      ],
    },
    {
      id: "compliance",
      title: "Compliance",
      icon: ShieldCheck,
      items: [
        {
          id: "compliance-aml",
          href: "/admin/compliance/aml",
          label: "AML screening",
          icon: ShieldCheck,
          match: (pathname) => pathname.startsWith("/admin/compliance/aml"),
          requirement: AML_REVIEW_ACCESS,
          ...queueBadge("aml", navCounts.amlScreeningsPending, navCounts),
        },
        {
          id: "compliance-sof",
          href: "/admin/compliance/source-of-funds",
          label: "Source of Funds",
          icon: ShieldAlert,
          match: (pathname) => pathname.startsWith("/admin/compliance/source-of-funds"),
          requirement: AML_REVIEW_ACCESS,
          ...queueBadge("source_of_funds", navCounts.sourceOfFundsPending, navCounts),
        },
        {
          // Open requests that are overdue or due within 7 days; nothing when none is close.
          id: "compliance-data-requests",
          href: "/admin/compliance/data-requests",
          label: "Data requests",
          icon: FileLock2,
          match: (pathname) => pathname.startsWith("/admin/compliance/data-requests"),
          requirement: DATA_REQUESTS_MANAGE_ACCESS,
          ...dataRequestsBadge(navCounts),
        },
      ],
    },
    {
      id: "finance",
      title: "Finance",
      icon: WalletCards,
      items: [
        {
          id: "finance-overview",
          href: "/admin/finance",
          label: "Finance overview",
          icon: Gauge,
          match: (pathname) => pathname === "/admin/finance",
          requirement: FINANCE_ACCESS,
        },
        {
          id: "payments",
          href: "/admin/payments",
          label: "Payments",
          icon: WalletCards,
          match: (pathname) =>
            pathname === "/admin/payments" || pathname.startsWith("/admin/payments/"),
          requirement: FINANCE_ACCESS,
          ...queueBadge("manual_review", navCounts.manualReviewCount, navCounts),
        },
        {
          id: "disputes",
          href: "/admin/disputes",
          label: "Disputes",
          icon: ShieldAlert,
          requirement: FINANCE_ACCESS,
          ...queueBadge("disputes", navCounts.disputesOpen, navCounts),
        },
        {
          id: "payouts",
          href: "/admin/payouts",
          label: "Payouts",
          icon: Banknote,
          requirement: FINANCE_ACCESS,
          ...queueBadge("failed_payouts", navCounts.payoutsFailed, navCounts),
        },
        {
          id: "accounting",
          href: "/admin/finance/accounting",
          label: "Accounting",
          icon: ScrollText,
          requirement: ACCOUNTING_QUEUE_READ_ACCESS,
        },
        {
          id: "bank-refunds",
          href: "/admin/finance/bank-refunds",
          label: "Bank refunds",
          icon: Landmark,
          requirement: DIRECT_BANK_REFUND_READ_ACCESS,
        },
        {
          id: "xero",
          href: "/admin/integrations/xero",
          label: "Xero",
          icon: Plug,
          requirement: FINANCE_ACCESS,
        },
        {
          id: "zoho-books",
          href: "/admin/integrations/zoho-books",
          label: "Zoho Books",
          icon: Plug,
          requirement: BOOKS_CONNECTION_MANAGE_ACCESS,
        },
      ],
    },
    {
      id: "people",
      title: "People",
      icon: Users,
      items: [
        {
          id: "clients",
          href: "/admin/clients",
          label: "Clients",
          icon: Users,
          requirement: USERS_DIRECTORY_ACCESS,
        },
        {
          id: "staff",
          href: "/admin/staff",
          label: "Staff",
          icon: ShieldCheck,
          requirement: USERS_DIRECTORY_ACCESS,
          // The directory and staff records; the access review has its own item.
          match: (pathname) =>
            exactOrNested("/admin/staff")(pathname) &&
            !exactOrNested(STAFF_ACCESS_REVIEW_PATH)(pathname),
        },
        {
          id: "staff-access",
          href: STAFF_ACCESS_REVIEW_PATH,
          label: "Access review",
          match: exactOrNested(STAFF_ACCESS_REVIEW_PATH),
          icon: ClipboardCheck,
          requirement: STAFF_ACCESS_REVIEW_ACCESS,
        },
        {
          // Enquiries from the contact form and the private sales page; the count is the new
          // ones waiting for this person, and warns once one is past its reply time.
          id: "enquiries",
          href: "/admin/enquiries",
          label: "Enquiries",
          icon: Mail,
          match: exactOrNested("/admin/enquiries"),
          requirement: ENQUIRIES_ACCESS,
          ...queueBadge("enquiries", navCounts.enquiriesWaiting, navCounts),
        },
        {
          // Problems buyers report with a paid purchase. It sits beside Enquiries: both are
          // client services answering a person, and the work item opens here. The count is the
          // reports nobody has taken on yet.
          id: "purchase-problems",
          href: "/admin/purchase-problems",
          label: "Purchase problems",
          icon: PackageX,
          match: exactOrNested("/admin/purchase-problems"),
          requirement: PURCHASE_PROBLEMS_ACCESS,
          ...queueBadge("purchase_problems", navCounts.purchaseProblemsOpen, navCounts),
        },
        {
          id: "legal-entities",
          href: "/admin/legal-entities",
          label: "Legal entities",
          icon: Building2,
          match: (pathname) => pathname.startsWith("/admin/legal-entities"),
          requirement: LEGAL_ENTITY_BROWSE_ACCESS,
          ...queueBadge(
            "stripe_requirements",
            navCounts.legalEntityStripeRequirementsCount,
            navCounts,
          ),
        },
        {
          id: "invitations",
          href: "/admin/invitations",
          label: "Invitations",
          icon: Mail,
          requirement: INVITATIONS_ACCESS,
          ...navBadge(navCounts.invitationsPending, "default"),
        },
        {
          id: "security",
          href: "/admin/settings/security",
          label: "Security",
          icon: KeyRound,
          requirement: PLATFORM_ADMIN_ACCESS,
        },
      ],
    },
    {
      id: "setup",
      title: "Setup",
      icon: SlidersHorizontal,
      items: [
        {
          id: "categories",
          href: "/admin/categories",
          label: "Categories",
          icon: ListTree,
          requirement: CATEGORIES_READ_ACCESS,
        },
        {
          id: "venues",
          href: "/admin/venues",
          label: "Venues",
          icon: MapPin,
          match: (pathname) => pathname.startsWith("/admin/venues"),
          requirement: VENUES_READ_ACCESS,
        },
        {
          id: "artists",
          href: "/admin/artists",
          label: "Artists",
          icon: Brush,
          ...queueBadge("artists", pendingArtistCount, navCounts),
          requirement: ARTISTS_ACCESS,
        },
        {
          id: "bidding",
          href: "/admin/settings/bidding",
          label: "Bidding",
          icon: Gavel,
          requirement: PLATFORM_ADMIN_ACCESS,
        },
        {
          id: "home-page",
          href: "/admin/settings/home-page",
          label: "Home page",
          icon: House,
          requirement: SALES_READ_ACCESS,
        },
        {
          id: "page-pictures",
          href: PAGE_PICTURES_PATH,
          label: "Page pictures",
          icon: Images,
          requirement: PAGE_COVERS_READ_ACCESS,
        },
        {
          id: "unlinked-originals",
          href: "/admin/settings/unlinked-originals",
          label: "Unlinked originals",
          icon: Link2Off,
          requirement: LOTS_READ_ACCESS,
        },
      ],
    },
  ];
}

export function getStaffNavGroups(
  role: UserRole,
  pendingSubmissionCount: number,
  staffRoles?: StaffRoles | undefined,
  pendingArtistCount = 0,
  navCounts?: AdminNavCounts,
): StaffNavGroupSpec[] {
  return filterGroups(
    role,
    staffRoles,
    buildStaffNavGroupSpecs(pendingSubmissionCount, pendingArtistCount, navCounts),
  );
}

/** Flat sidebar items (legacy / mobile bottom sheet). */
export function getStaffNavItems(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  pendingSubmissionCount = 0,
  pendingArtistCount = 0,
  navCounts?: AdminNavCounts,
): AppShellNavItem[] {
  return getStaffNavGroups(
    role,
    pendingSubmissionCount,
    staffRoles,
    pendingArtistCount,
    navCounts,
  ).flatMap((g) => g.items.map((spec) => staffNavItemToAppShellItem(spec)));
}

/** Longest-prefix nav item label for nested admin routes (breadcrumbs parent). */
export function getStaffNavParentLabel(
  pathname: string,
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  pendingSubmissionCount = 0,
  pendingArtistCount = 0,
  navCounts?: AdminNavCounts,
): string | null {
  const items = getStaffNavGroups(
    role,
    pendingSubmissionCount,
    staffRoles,
    pendingArtistCount,
    navCounts,
  ).flatMap((g) => g.items);
  let best: { hrefLen: number; label: string } | null = null;

  for (const item of items) {
    const isActive = item.match
      ? item.match(pathname)
      : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (!isActive) continue;
    if (pathname === item.href) continue;
    const hrefLen = item.href.length;
    if (!best || hrefLen > best.hrefLen) {
      best = { hrefLen, label: item.label };
    }
  }
  return best?.label ?? null;
}

const STAFF_MOBILE_TAB_IDS = ["home", "submissions", "lots", "sales", "more"] as const;
const FINANCE_MOBILE_TAB_IDS = ["payments", "disputes", "payouts", "xero"] as const;

/** Primary staff routes for the mobile bottom bar (max 5). */
export function getStaffMobileBottomTabs(
  role: UserRole,
  staffRoles: StaffRoles | undefined,
  pendingSubmissionCount = 0,
  pendingArtistCount = 0,
  financeOnly = false,
  navCounts?: AdminNavCounts,
): AppShellNavItem[] {
  const allowed = new Set<string>(financeOnly ? FINANCE_MOBILE_TAB_IDS : STAFF_MOBILE_TAB_IDS);
  const items = getStaffNavItems(
    role,
    staffRoles,
    pendingSubmissionCount,
    pendingArtistCount,
    navCounts,
  ).filter((item) => allowed.has(item.id));
  if (!items.some((i) => i.id === "more")) {
    items.push({
      id: "more",
      href: "#more",
      label: "More",
      icon: MoreHorizontal,
      match: () => false,
    });
  }
  return items;
}

export function staffNavItemToAppShellItem(spec: StaffNavItemSpec): AppShellNavItem {
  const base: AppShellNavItem = {
    id: spec.id,
    href: spec.href,
    label: spec.label,
    icon: spec.icon,
    match: spec.match ?? exactOrNested(spec.href),
  };
  return {
    ...base,
    ...(spec.badge !== undefined ? { badge: spec.badge } : {}),
    ...(spec.badgeTone !== undefined ? { badgeTone: spec.badgeTone } : {}),
  };
}

/** The admin root: every staff page sits under it, so it names only itself, never a descendant. */
const ADMIN_ROOT = "/admin";

/**
 * The navigation item a path belongs to (longest matching link), whatever the person's role:
 * the page's name and the capability it needs, e.g. to explain an access refusal. A detail
 * route resolves to its parent section; a route with no section of its own resolves to null
 * (Home is matched only by `/admin` itself).
 */
export function findStaffNavItemForPath(pathname: string): StaffNavItemSpec | null {
  const path = pathname.split(/[?#]/)[0] ?? pathname;
  let best: StaffNavItemSpec | null = null;
  for (const item of buildStaffNavGroupSpecs(0).flatMap((group) => group.items)) {
    const matches =
      path === item.href || (item.href !== ADMIN_ROOT && path.startsWith(`${item.href}/`));
    if (matches && (!best || item.href.length > best.href.length)) best = item;
  }
  return best;
}
