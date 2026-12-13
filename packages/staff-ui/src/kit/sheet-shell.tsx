"use client";

import { Archive, FileText, Inbox, LayoutDashboard, Pencil } from "lucide-react";
import { StaffAvatar } from "../display/staff-avatar.js";
import { StaffButton } from "../primitives/button.js";
import { AccountMenu } from "../shell/account-menu.js";
import { StaffBreadcrumbs } from "../shell/breadcrumbs.js";
import { NavCountDot, NavCountPill } from "../shell/nav-count.js";
import { OverflowMenu } from "../shell/overflow-menu.js";
import { MetaItem, PageHeader } from "../shell/page-header.js";
import { ProductSwitcher } from "../shell/product-switcher.js";
import { RecordPager } from "../shell/record-pager.js";
import { SidebarNav } from "../shell/sidebar-nav.js";
import { StaffMark } from "../shell/staff-mark.js";
import { buildStaffProducts } from "../shell/staff-products.js";
import type { StaffNavCountTone, StaffNavGroup } from "../shell/types.js";
import { Link } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const noop = () => undefined;
const TONES: readonly StaffNavCountTone[] = ["neutral", "attention", "warning", "danger"];

const NAV: readonly StaffNavGroup[] = [
  {
    id: "top",
    items: [{ href: "/overview", label: "Overview", icon: LayoutDashboard }],
  },
  {
    id: "money",
    title: "Money",
    items: [
      {
        href: "/invoices",
        label: "Invoices",
        icon: FileText,
        count: 3,
        countTone: "danger",
      },
      { href: "/enquiries", label: "Enquiries", icon: Inbox, count: 12, countTone: "attention" },
    ],
  },
];

const PRODUCT_HREFS = { "lax-admin": "#lax", "bid-admin": "#bid" };

function Switcher({ current }: { current: "lax-admin" | "bid-admin" }) {
  const products = buildStaffProducts({
    current,
    accessible: ["lax-admin", "bid-admin"],
    hrefs: PRODUCT_HREFS,
  });
  const here = products.find((product) => product.id === current);
  return here ? <ProductSwitcher current={here} products={products} /> : null;
}

export function SheetShell() {
  return (
    <KitSection
      id="kit-shell"
      title="Shell pieces"
      description="The header, breadcrumbs, pager, overflow and account menus, nav counts and product marks that frame every page."
    >
      <KitState label="Page header">
        <PageHeader
          title="Invoices"
          description="What buyers owe, and what has been paid."
          primaryAction={<StaffButton variant="primary">New invoice</StaffButton>}
          secondaryActions={<StaffButton>Export</StaffButton>}
        />
      </KitState>
      <KitState label="Record header">
        <PageHeader
          title="INV-1042"
          meta={
            <>
              <MetaItem label="Client">Northbank Gallery</MetaItem>
              <MetaItem label="Amount">£6,450.00</MetaItem>
            </>
          }
        />
      </KitState>
      <KitState label="Breadcrumbs">
        <StaffBreadcrumbs
          Link={Link}
          items={[
            { label: "Clients", href: "#c" },
            { label: "Northbank Gallery", href: "#n" },
            { label: "Invoices" },
          ]}
        />
      </KitState>
      <KitState label="Record pager">
        <div className="flex gap-6">
          <RecordPager
            position={3}
            total={50}
            previousHref="#2"
            nextHref="#4"
            Link={Link}
            navigate={noop}
            shortcuts={false}
          />
          <RecordPager
            position={1}
            total={50}
            previousHref={null}
            nextHref="#2"
            Link={Link}
            navigate={noop}
            shortcuts={false}
          />
        </div>
      </KitState>
      <KitState label="Overflow menu">
        <OverflowMenu
          actions={[
            { id: "edit", label: "Edit", icon: Pencil, onSelect: noop },
            {
              id: "refund",
              label: "Refund",
              disabledNote: "Refunds open once payment settles",
              disabled: true,
            },
            { id: "archive", label: "Archive", icon: Archive, tone: "danger", onSelect: noop },
          ]}
        />
      </KitState>
      <KitState label="Account menu">
        <AccountMenu
          user={{ name: "Lena Fischer", email: "lena@example.com", roleLabel: "Finance" }}
          theme="system"
          onThemeChange={noop}
          onSignOut={noop}
        />
      </KitState>
      <KitState label="Sidebar nav, expanded">
        <div className="w-60 rounded-staff-md border border-staff-line bg-staff-surface">
          <SidebarNav
            groups={NAV}
            pathname="/invoices/1042"
            Link={Link}
            label="Example, expanded"
          />
        </div>
      </KitState>
      <KitState label="Sidebar nav, collapsed">
        <div className="w-14 rounded-staff-md border border-staff-line bg-staff-surface">
          <SidebarNav
            groups={NAV}
            pathname="/invoices/1042"
            Link={Link}
            collapsed
            label="Example, collapsed"
          />
        </div>
      </KitState>
      <KitState label="Product switcher, LAX (open to see)">
        <div className="w-60">
          <Switcher current="lax-admin" />
        </div>
      </KitState>
      <KitState label="Product switcher, Bid (open to see)">
        <div className="w-60">
          <Switcher current="bid-admin" />
        </div>
      </KitState>
      <KitState label="Nav counts">
        <div className="flex flex-wrap items-center gap-3">
          {TONES.map((tone) => (
            <span key={tone} className="flex items-center gap-2 text-staff-xs text-staff-muted">
              {tone}
              <NavCountPill value={7} tone={tone} />
              <span className="relative size-4 rounded-staff-xs bg-staff-neutral-bg">
                <NavCountDot tone={tone} />
              </span>
            </span>
          ))}
        </div>
      </KitState>
      <KitState label="Marks">
        <div className="flex items-center gap-6">
          <StaffMark mark="lax" height={20} />
          <StaffMark mark="bid" height={20} />
          <StaffAvatar name="Lena Fischer" />
        </div>
      </KitState>
    </KitSection>
  );
}
