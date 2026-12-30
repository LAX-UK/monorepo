declare global {
  interface Window {
    __path?: string;
  }
}
import { DashboardListPage } from "@/components/dashboard/dashboard-list-page";
import { DashboardPageHeader } from "@/components/dashboard/primitives/dashboard-page-header";
import { WatchingView } from "@/components/dashboard/watchlist/watching-view";
import { MemberList } from "@/components/legal-entity/member-list";
import { InviteMembersButton } from "@/components/organisation-team/invite-members-dialog";
import { WorkspacePageTabs } from "@/components/organisation-team/workspace-page-tabs";
import { ClientShell } from "@/components/shell/client-shell";
import { ConsentProvider } from "@/lib/analytics/consent/context";
import { buildAccountChrome } from "@/lib/navigation/account-switcher-model";
import { clientNavScopeFor } from "@/lib/navigation/client-nav-scope";
import type { WatchedLotRowVm } from "@/lib/watching/watching.vm";
import { createRoot } from "react-dom/client";

/**
 * The screens this change touches, drawn by the real components over made-up data: the Watching
 * list with ended lots, and the Team members page with nobody on it, each inside the workspace
 * shell, plus the phone header with an organisation account and a long page title.
 */
const user = {
  id: "u1",
  email: "alex.sample@example.test",
  name: "Alex Sample",
  role: "user",
  image: null,
} as never;

const org = {
  id: "org-1",
  displayName: "Sample Gallery Collective",
  kind: "organisation",
  subkind: "gallery",
  status: "approved",
  role: "owner",
  isPrimaryAdmin: true,
} as never;

const chrome = (organisation: boolean, switcher = organisation) =>
  buildAccountChrome({
    personName: user.name,
    memberships: switcher ? [org] : [],
    actingId: organisation ? "org-1" : null,
    orgModuleEnabled: true,
    pendingInvitations: 0,
  });

const lot = (
  id: number,
  title: string,
  ended: boolean,
  standing: WatchedLotRowVm["standing"],
  figure: WatchedLotRowVm["figure"],
  moment: string,
): WatchedLotRowVm => ({
  lotId: String(id),
  href: `/lot/${id}`,
  title,
  image: null,
  displayStyle: "wall",
  lotLabel: `Lot ${id}`,
  saleTitle: "Modern and Contemporary Art",
  moment,
  standing,
  figure,
  ended,
  closesAt: ended ? 1000 - id : 2000 + id,
  watchedAt: id,
  startsAt: 0,
  reminder: null,
});

const live = [
  lot(
    12,
    "Harbour at Dusk, oil on canvas",
    false,
    { label: "Winning", tone: "success", shape: "check" },
    { value: "£1,800", label: "current bid" },
    "closes Today 18:00",
  ),
  lot(
    31,
    "Study in Blue, gouache",
    false,
    { label: "Not bidding", tone: "neutral", shape: "ring" },
    { value: "£600 – £900", label: "estimate" },
    "opens 14 Jan",
  ),
];
const ended = [
  lot(
    4,
    "Two Figures, bronze",
    true,
    { label: "Sold", tone: "neutral", shape: "ring" },
    { value: "£4,200", label: "sold for" },
    "closed 2 Dec",
  ),
  lot(
    7,
    "Quiet Room, lithograph",
    true,
    { label: "Closed", tone: "neutral", shape: "ring" },
    { value: "–", label: "not sold" },
    "closed 28 Nov",
  ),
];

const watching = (lots: WatchedLotRowVm[]) => (
  <DashboardListPage
    title="Watching"
    description="Lots, artists and searches you follow, and what we tell you about them."
  >
    <WatchingView
      lots={lots}
      artists={[]}
      searches={[]}
      reach={null}
      emailAccess="ok"
      organisation={null}
    />
  </DashboardListPage>
);

const team = (
  <div className="space-y-6">
    <DashboardPageHeader
      title="Team"
      description="Who can act for Sample Gallery Collective, and what each person can do."
      actions={<InviteMembersButton />}
    />
    <WorkspacePageTabs
      label="Team"
      items={[
        { id: "members", label: "Members", href: "/team", count: 0 },
        { id: "invitations", label: "Invitations", href: "/team/invitations", count: 0 },
        { id: "bidding", label: "Who can bid", href: "/team/bidding" },
        { id: "activity", label: "Activity", href: "/team/activity" },
      ]}
    />
    <MemberList
      legalEntityId="org-1"
      organisationName="Sample Gallery Collective"
      rows={[]}
      inviteAction={<InviteMembersButton />}
    />
  </div>
);

type Scene = { path: string; organisation: boolean; switcher?: boolean; body: React.ReactNode };
const scenes: Record<string, Scene> = {
  "watching-ended": { path: "/watching", organisation: false, body: watching([...live, ...ended]) },
  "watching-cleared": { path: "/watching", organisation: false, body: watching(live) },
  "team-members-empty": { path: "/team", organisation: true, body: team },
  "watching-personal-switcher": {
    path: "/watching",
    organisation: false,
    switcher: true,
    body: watching([...live, ...ended]),
  },
  "team-phone-header": { path: "/team/invitations", organisation: true, body: team },
};

(window as unknown as { mount: (id: string) => void }).mount = (id) => {
  const scene = scenes[id] as Scene;
  window.__path = scene.path;
  const root = document.getElementById("root") as HTMLElement;
  createRoot(root).render(
    <ConsentProvider
      initialSnapshot={{
        v: 1,
        ts: "2026-01-01T00:00:00.000Z",
        necessary: true,
        analytics: false,
        marketing: false,
        marketingOffered: true,
      }}
    >
      <ClientShell
        user={user}
        navScope={clientNavScopeFor(scene.organisation ? (org as never) : null, false)}
        account={chrome(scene.organisation, scene.switcher ?? scene.organisation)}
      >
        {scene.body}
      </ClientShell>
    </ConsentProvider>,
  );
};
