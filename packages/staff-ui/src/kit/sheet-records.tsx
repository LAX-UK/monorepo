"use client";

import * as React from "react";
import { AttentionList } from "../display/attention-list.js";
import { CopyButton, CopyableId } from "../display/copy-button.js";
import { KeyValueList } from "../display/key-value-list.js";
import { LinkList } from "../display/link-list.js";
import { StaffStatusBadge } from "../display/staff-status-badge.js";
import { StatGrid } from "../display/stat-grid.js";
import { ViewOnlyBadge } from "../display/states.js";
import { Timeline } from "../display/timeline.js";
import { DetailPanel } from "../panels/detail-panel.js";
import { StaffButton } from "../primitives/button.js";
import { MetaItem } from "../shell/page-header.js";
import { DetailPage } from "../templates/detail-page.js";
import { Link } from "./kit-data.js";
import { KitSection, KitState } from "./kit-frame.js";

const noop = () => undefined;

const FACTS = [
  { label: "Client", value: "Northbank Gallery" },
  { label: "Reference", value: "INV-1042", copyValue: "INV-1042" },
  { label: "Amount", value: "£6,450.00", numeric: true },
  { label: "Reserve", value: "" },
  { label: "Notes", value: "Collected in person; framing quoted separately." },
];

const EVENTS = [
  {
    id: "1",
    title: "Payment reminder sent",
    at: "2026-10-12T09:30:00Z",
    actor: "System",
    tone: "warning" as const,
  },
  {
    id: "2",
    title: "Invoice issued",
    at: "2026-10-02T09:30:00Z",
    actor: "Lena Fischer",
    detail: "Net 14 days",
  },
  { id: "3", title: "Lot sold", at: null, noTime: "Time not recorded" },
];

const STATUS = { tone: "danger", label: "Overdue" } as const;

export function SheetKeyValue() {
  return (
    <KitSection
      id="kit-key-value"
      title="KeyValueList"
      description="Facts about a record. A missing value shows a dash, a reference carries its copy button."
    >
      <KitState label="Default">
        <KeyValueList items={FACTS} />
      </KitState>
      <KitState label="Two columns">
        <KeyValueList items={FACTS} columns={2} />
      </KitState>
      <KitState label="Empty">
        <KeyValueList items={[]} />
      </KitState>
    </KitSection>
  );
}

export function SheetStats() {
  const items = [
    { id: "a", label: "Open", value: "12", hint: "3 need a reminder" },
    { id: "b", label: "Overdue", value: "3", tone: "critical" as const },
    { id: "c", label: "Paid", value: "48" },
  ];
  return (
    <KitSection
      id="kit-stat-grid"
      title="StatGrid"
      description="Headline numbers for a record in one hairline card."
    >
      <KitState label="Default">
        <StatGrid label="Invoice figures" items={items} />
      </KitState>
      <KitState label="With period, two columns">
        <StatGrid label="Invoice figures" items={items.slice(0, 2)} period="Last 30 days" />
      </KitState>
      <KitState label="Missing value">
        <StatGrid
          label="Sale figures"
          items={[
            { id: "a", label: "Reserve", value: null, emptyText: "Not set" },
            { id: "b", label: "Estimate", value: "£1,200" },
          ]}
        />
      </KitState>
    </KitSection>
  );
}

export function SheetTimeline() {
  return (
    <KitSection
      id="kit-timeline"
      title="Timeline"
      description="Activity and audit history, newest first."
    >
      <KitState label="Default">
        <Timeline label="Invoice activity" events={EVENTS} />
      </KitState>
      <KitState label="Empty">
        <Timeline label="Invoice activity" events={[]} />
      </KitState>
    </KitSection>
  );
}

const RETRY = (
  <button type="button" className="staff-focus font-medium underline">
    Try again
  </button>
);

const WORKS_QUEUES = [
  {
    id: "p",
    label: "failed payouts",
    count: 2,
    href: "#p",
    oldest: "oldest 2 days",
    tone: "danger",
  },
  {
    id: "m",
    label: "payments waiting for manual review",
    count: 31,
    href: "#m",
    oldest: "oldest 6 days",
    tone: "warning",
  },
  { id: "s", label: "submissions under review", count: 6, href: "#s", oldest: "oldest 4 days" },
] as const;

export function SheetAttention() {
  return (
    <KitSection
      id="kit-attention"
      title="AttentionList"
      description="The queues that need someone, most urgent first, each a link to its filtered list."
    >
      <KitState label="Default">
        <AttentionList
          Link={Link}
          items={[
            {
              id: "a",
              label: "invoices overdue",
              count: 3,
              href: "#a",
              oldest: "oldest 9 days",
              tone: "danger",
            },
            { id: "b", label: "payouts waiting", count: 2, href: "#b", tone: "warning" },
            { id: "c", label: "enquiries unread", count: 5, href: "#c" },
            { id: "d", label: "holds cleared", count: 0, href: "#d" },
          ]}
        />
      </KitState>
      <KitState label="With a closing action">
        <AttentionList
          Link={Link}
          footer={{ summary: "All 50 in Works", actionLabel: "Open Works", href: "#works" }}
          items={[
            {
              id: "a",
              label: "data requests past their legal date",
              count: 2,
              href: "#a",
              oldest: "oldest 3 days",
              tone: "danger",
            },
            { id: "b", label: "lots awaiting photography", count: 12, href: "#b" },
          ]}
        />
      </KitState>
      <KitState label="All clear">
        <AttentionList Link={Link} items={[{ id: "d", label: "holds", count: 0, href: "#d" }]} />
      </KitState>
      <KitState label="A count that could not be read: a dash, never 0">
        <AttentionList
          Link={Link}
          items={[
            ...WORKS_QUEUES,
            {
              id: "u",
              label: "purchase problems nobody has taken on",
              count: 0,
              href: "#u",
              unavailable: true,
            },
          ]}
        />
      </KitState>
      <KitState label="Past a legal date: the warning icon">
        <AttentionList
          Link={Link}
          items={[
            {
              id: "l",
              label: "data requests due or overdue",
              count: 2,
              href: "#l",
              oldest: "oldest 9 days",
              tone: "danger",
              legal: true,
            },
            { id: "b", label: "lots awaiting photography", count: 12, href: "#b" },
          ]}
        />
      </KitState>
      <KitState label="With a description, and View only beside it">
        <AttentionList
          Link={Link}
          title="Needs you"
          description={
            <>
              Everyone's queues
              <ViewOnlyBadge />
            </>
          }
          footer={{ summary: "All 50 in Works", actionLabel: "Open Works", href: "#works" }}
          items={WORKS_QUEUES}
        />
      </KitState>
      <KitState label="Loading: placeholder rows and a closing line, at the list's size">
        <AttentionList
          Link={Link}
          title="Needs you"
          description="Your areas"
          items={[]}
          state="loading"
        />
      </KitState>
      <KitState label="Failed: the same size, with Try again">
        <AttentionList
          Link={Link}
          title="Needs you"
          description="Your areas"
          items={[]}
          state="error"
          listName="Works"
          listHref="#works"
          retry={RETRY}
        />
      </KitState>
      <KitState label="LinkList: rows with a line under them, and the same closing line">
        <LinkList
          Link={Link}
          title="Assigned to you"
          footer={{ summary: "All 8 assigned to you", actionLabel: "Open Works", href: "#works" }}
          items={[
            {
              id: "a",
              label: "Write the catalogue note for lot 112",
              description: "Watches and Fine Jewellery · Overdue since Sat",
              href: "#a",
            },
            {
              id: "b",
              label: "Review submission from M. Okafor",
              description: "Due today, 17:00",
              href: "#b",
            },
            {
              id: "c",
              label: "Photograph the Vacheron pieces",
              description: "Due tomorrow",
              href: "#c",
            },
          ]}
        />
      </KitState>
      <KitState label="LinkList loading">
        <LinkList
          Link={Link}
          title="Assigned to you"
          footer={{ summary: "All 8 assigned to you", actionLabel: "Open Works", href: "#works" }}
          items={[]}
          state="loading"
        />
      </KitState>
      <KitState label="LinkList failed">
        <LinkList
          Link={Link}
          title="Assigned to you"
          footer={{ summary: "All 8 assigned to you", actionLabel: "Open Works", href: "#works" }}
          items={[]}
          state="error"
          listName="Works"
          listHref="#works"
          retry={RETRY}
        />
      </KitState>
    </KitSection>
  );
}

export function SheetCopy() {
  return (
    <KitSection
      id="kit-copy"
      title="CopyButton"
      description="Copies one reference in a click and says so. CopyableId sets it beside its value."
    >
      <KitState label="Button">
        <CopyButton value="INV-1042" label="Invoice ID" />
      </KitState>
      <KitState label="With reference, mono">
        <CopyableId value="INV-1042" label="Invoice ID" />
      </KitState>
      <KitState label="With reference, interface face">
        <CopyableId value="INV-1042" label="Invoice ID" face="interface" />
      </KitState>
    </KitSection>
  );
}

function PanelDemo({ state }: { state: "full" | "minimal" }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <StaffButton size="sm" onClick={() => setOpen(true)}>
        {state === "full" ? "Open panel" : "Open minimal panel"}
      </StaffButton>
      <DetailPanel
        open={open}
        onOpenChange={setOpen}
        title="INV-1042"
        {...(state === "full"
          ? {
              status: <StaffStatusBadge status={STATUS} />,
              meta: [{ label: "Issued", value: "2 Oct 2026" }],
              summary: FACTS,
              headerFacts: ["Client" as const],
              fullPage: { href: "#record", Link },
              activity: <Timeline label="Invoice activity" events={EVENTS} />,
              footer: <StaffButton variant="primary">Send reminder</StaffButton>,
            }
          : {})}
      >
        <p className="text-staff-sm text-staff-muted">The record&apos;s sections go here.</p>
      </DetailPanel>
    </>
  );
}

export function SheetDetail() {
  const base = {
    title: "INV-1042",
    status: <StaffStatusBadge status={STATUS} />,
    meta: <MetaItem label="Issued">2 Oct 2026</MetaItem>,
    summary: FACTS,
    reference: { value: "INV-1042", label: "Invoice ID" },
  };
  return (
    <>
      <KitSection
        id="kit-detail-page"
        title="DetailPage"
        description="A record's page: header, key facts, sections of work and the activity rail."
      >
        <KitState label="Default">
          <DetailPage
            {...base}
            primaryAction={<StaffButton variant="primary">Send reminder</StaffButton>}
            rail={<Timeline label="Invoice activity" events={EVENTS} />}
          >
            <p className="text-staff-sm text-staff-muted">Sections of work go here.</p>
          </DetailPage>
        </KitState>
        <KitState label="Loading">
          <DetailPage title="Invoice" loading />
        </KitState>
        <KitState label="Error">
          <DetailPage
            title="Invoice"
            error={{ description: "The invoice did not load.", onRetry: noop }}
          />
        </KitState>
        <KitState label="Read only">
          <DetailPage {...base} access="read-only" roleLabel="Finance" />
        </KitState>
        <KitState label="No access">
          <DetailPage title="Invoice" access="denied" resource="Invoices" requiredRole="Finance" />
        </KitState>
      </KitSection>
      <KitSection
        id="kit-detail-panel"
        title="DetailPanel"
        description="The record beside its list: facts, activity and footer actions. Opens from the buttons below."
      >
        <KitState label="Full (open to see)">
          <PanelDemo state="full" />
        </KitState>
        <KitState label="Title only (open to see)">
          <PanelDemo state="minimal" />
        </KitState>
      </KitSection>
    </>
  );
}
