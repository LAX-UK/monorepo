import { ImpersonationBanner } from "@/components/admin/impersonation-banner";
import { ChartRenderer } from "@/components/charts/chart-renderer";
import {
  AccountMenu,
  PageHeader,
  StaffProductProvider,
  StaffShell,
  StaffTooltipProvider,
} from "@auction/staff-ui";
import { ChartColumn, Gavel, LayoutDashboard } from "lucide-react";
import { createRoot } from "react-dom/client";

function Anchor({ href, ...rest }: { href: string }) {
  return <a href={href} {...rest} />;
}

const product = {
  id: "bid-admin",
  mark: "bid",
  name: "Bid admin",
  markName: "Bid",
  description: "Sales, lots and clients",
  href: "/admin",
} as const;

const navGroups = [
  {
    id: "main",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Analytics", icon: ChartColumn },
      { href: "/admin/sales", label: "Sales", icon: Gavel },
    ],
  },
] as never;

const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const scans = [12, 18, 9, 24, 31, 15, 22];
const line = days.map((x, i) => ({ x, y: scans[i] ?? 0 }));
const bars = days.map((label, i) => ({ label, value: scans[i] ?? 0 }));
const donut = [
  { label: "Viewed", value: 40 },
  { label: "Registered", value: 25 },
  { label: "Bid", value: 15 },
  { label: "Lost", value: 6 },
];

function Page({ banner, children }: { banner: boolean; children: React.ReactNode }) {
  return (
    <StaffShell
      product={product}
      products={[product]}
      navGroups={navGroups}
      pathname="/admin/analytics"
      Link={Anchor as never}
      navigate={() => undefined}
      account={
        <AccountMenu
          user={{
            name: "Sample Admin",
            email: "sample@example.com",
            roleLabel: "Cataloguer and Fulfilment",
          }}
          theme="system"
          onThemeChange={() => undefined}
          onSignOut={() => undefined}
        />
      }
      {...(banner
        ? {
            banner: (
              <ImpersonationBanner
                entityName="Harbour Fine Art Ltd"
                expiresAtIso={new Date(Date.now() + 14 * 60_000 + 20_000).toISOString()}
              />
            ),
          }
        : {})}
    >
      <PageHeader title="QR analytics" />
      <div className="mt-4 grid gap-4 md:grid-cols-3">{children}</div>
    </StaffShell>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-staff-lg border border-staff-line bg-staff-surface p-4">
      <h2 className="mb-3 text-staff-sm font-medium">{title}</h2>
      {children}
    </section>
  );
}

const charts = (
  <>
    <Card title="Scans per day">
      <ChartRenderer kind="line" data={line} />
    </Card>
    <Card title="Scans by weekday">
      <ChartRenderer kind="bar" data={bars} />
    </Card>
    <Card title="Conversion">
      <ChartRenderer kind="donut" data={donut} />
    </Card>
  </>
);

const scenarios: Record<string, () => JSX.Element> = {
  "banner-off": () => <Page banner={false}>{charts}</Page>,
  "banner-on": () => <Page banner>{charts}</Page>,
};

(window as unknown as { mountScenario: (n: string) => void }).mountScenario = (name) => {
  const root = document.getElementById("root") as HTMLElement;
  createRoot(root).render(
    <StaffProductProvider product="bid">
      <StaffTooltipProvider>{scenarios[name]?.()}</StaffTooltipProvider>
    </StaffProductProvider>,
  );
};
