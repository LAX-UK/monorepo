"use client";

import {
  type PersonActionAccess,
  type PersonActionTarget,
  usePersonActions,
} from "@/components/admin/people/use-person-actions";
import { InPageTabLink } from "@/components/admin/staff/in-page-tab-link";
import { StaffEditableTitle } from "@/components/admin/staff/staff-editable-title";
import {
  UserDetailContextRail,
  type UserDetailOrganisation,
} from "@/components/admin/user-detail-context-rail";
import { adminUpdateClientDisplayNameFieldAction } from "@/lib/actions/admin/field-updates";
import type { UserAttentionItem } from "@/lib/admin/admin-user-readiness.vm";
import {
  type ClientLaxAuctionsView,
  HIDDEN_CLIENT_LAX_AUCTIONS,
} from "@/lib/admin/people/client-lax-auctions.vm";
import type { PeopleRecordPager } from "@/lib/admin/people/people-record-href";
import { staffIdentityStatus, staffStatus } from "@/lib/admin/staff-kit-status";
import { staffRolesLabel } from "@/lib/admin/staff-role-presenter";
import type { AdminUserDetailPayload } from "@/lib/data/http/admin.server";
import { notify } from "@/lib/ui/notify";
import {
  DetailColumns,
  DetailPage,
  type IssueItem,
  IssueList,
  MetaItem,
  type OverflowAction,
  OverflowMenu,
  RecordPager,
  StaffBreadcrumbs,
  StaffButton,
  StaffDate,
  type StaffLinkComponent,
  StatusBadge,
  TabNav,
} from "@auction/staff-ui";
import { type UserRole, type UserStaffRole, normalizeStaffRoles } from "@auction/types";
import { Copy, Mail } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

const NextLink: StaffLinkComponent = Link;

const ISSUE_TONE = { critical: "danger", warning: "warning", info: "neutral" } as const;

export type PeopleDetailTab = {
  id: string;
  label: string;
  content: ReactNode;
  count?: number;
};

type Props = {
  user: AdminUserDetailPayload;
  /** The list this person was opened from (`?list=`, or an older `?returnTo=`). */
  listHref: string;
  listLabel: string;
  /** Their place in the list they were opened from, to step to the previous or next person. */
  pager?: PeopleRecordPager | null;
  access: PersonActionAccess;
  tabs: PeopleDetailTab[];
  attentionItems?: readonly UserAttentionItem[];
  legalEntitiesForActions?: UserDetailOrganisation[];
  organisationsDenied?: boolean;
  showContextRail?: boolean;
  /** Holds a lax admin role now, which makes the account staff even when its role is client. */
  holdsLaxAdminRole?: boolean;
  /** What the page says about LAX Auctions: the header's "via LAX Auctions" and the side panel. */
  laxAuctions?: ClientLaxAuctionsView;
};

function copy(value: string, noun: string) {
  void navigator.clipboard
    ?.writeText(value)
    .then(() => notify.success(`${noun} copied`))
    .catch(() => notify.error(`Could not copy the ${noun.toLowerCase()}`));
}

/**
 * A person's page (client or staff) on the staff record template: who they are and their
 * standing in the header, account actions in the header and overflow menu (the destructive ones
 * last, each confirmed through the kit), what needs attention, then the person's sections, as
 * `?tab=` tabs when there are several, beside a rail of context for clients.
 */
export function PeopleDetailShell({
  user,
  listHref,
  listLabel,
  pager = null,
  access,
  tabs,
  attentionItems = [],
  legalEntitiesForActions = [],
  organisationsDenied = false,
  showContextRail = true,
  holdsLaxAdminRole = false,
  laxAuctions = HIDDEN_CLIENT_LAX_AUCTIONS,
}: Props) {
  const pathname = usePathname() ?? "";
  const searchParams = useSearchParams();
  const router = useRouter();
  const actions = usePersonActions(access);
  const isStaff = user.role === "staff";
  const canAct =
    access.canModerate || access.canManageRoles || Boolean(access.emailChange?.canChange);

  const defaultTab = tabs[0]?.id ?? "overview";
  const activeTab = tabs.find((tab) => tab.id === searchParams.get("tab"))?.id ?? defaultTab;
  const tabHref = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id === defaultTab) params.delete("tab");
    else params.set("tab", id);
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const standing = staffStatus("user", user.suspendedAt ? "suspended" : "active");
  const identity = staffIdentityStatus(user.kycStatus);
  const staffRole = (user.staffRole as UserStaffRole | null) ?? null;
  const target: PersonActionTarget = {
    id: user.id,
    name: user.name,
    role: user.role as UserRole,
    staffRole,
    staffRoles: normalizeStaffRoles(user.staffRoles),
    suspended: Boolean(user.suspendedAt),
    twoFactorEnabled: user.twoFactorEnabled,
    holdsLaxAdminRole,
    email: user.email,
    kycStatus: user.kycStatus,
  };

  const overflow: OverflowAction[] = [
    {
      id: "copy-id",
      label: "Copy user ID",
      icon: Copy,
      onSelect: () => copy(user.id, "User ID"),
    },
    {
      id: "copy-email",
      label: "Copy email",
      icon: Mail,
      onSelect: () => copy(user.email, "Email"),
    },
    // Changing the role has its own button in the header.
    ...actions.actionsFor(target).filter((action) => action.id !== "role"),
  ];

  const issues: IssueItem[] = attentionItems.map((item) => ({
    id: item.id,
    label: item.message,
    tone: ISSUE_TONE[item.severity],
    action: { label: "Review", href: item.href },
  }));

  const rail =
    !isStaff && showContextRail ? (
      <UserDetailContextRail
        legalEntities={legalEntitiesForActions}
        organisationsDenied={organisationsDenied}
        laxAuctions={laxAuctions}
      />
    ) : null;

  return (
    <>
      <DetailPage
        renderHeading
        {...(pager
          ? {
              pager: (
                <RecordPager
                  position={pager.position}
                  total={pager.total}
                  previousHref={pager.previousHref}
                  nextHref={pager.nextHref}
                  listQuery={pager.listQuery}
                  noun={isStaff ? "staff member" : "client"}
                  Link={NextLink}
                  navigate={(href) => router.push(href)}
                />
              ),
            }
          : {})}
        breadcrumbs={
          <StaffBreadcrumbs
            Link={NextLink}
            items={[{ label: listLabel, href: listHref }, { label: user.name }]}
          />
        }
        title={
          <StaffEditableTitle
            value={user.name}
            label={isStaff ? "staff member" : "client"}
            editable={canAct}
            onSave={(next) => adminUpdateClientDisplayNameFieldAction(user.id, next)}
          />
        }
        status={
          <>
            <StatusBadge tone={standing.tone}>{standing.label}</StatusBadge>
            {isStaff ? (
              <StatusBadge tone="neutral">
                {staffRolesLabel(normalizeStaffRoles(user.staffRoles))}
              </StatusBadge>
            ) : (
              <StatusBadge tone={identity.tone}>{identity.label}</StatusBadge>
            )}
          </>
        }
        meta={
          <>
            <MetaItem label="Email">{user.email}</MetaItem>
            <MetaItem label="Joined">
              <StaffDate value={user.createdAt} withTime className="text-staff-fg" />
              {!isStaff && laxAuctions.visible && laxAuctions.joinedVia
                ? " · via LAX Auctions"
                : null}
            </MetaItem>
          </>
        }
        secondaryActions={
          // A staff member's roles are managed in their roles section; this turns a client into staff.
          access.canManageRoles && !isStaff ? (
            <StaffButton variant="secondary" onClick={() => actions.changeRole(target)}>
              Change role
            </StaffButton>
          ) : null
        }
        overflow={<OverflowMenu label="More account actions" Link={NextLink} actions={overflow} />}
        access={canAct ? "full" : "read-only"}
        notice={
          issues.length > 0 ? <IssueList items={issues} Link={NextLink} allClear={null} /> : null
        }
        tabs={
          tabs.length > 1 ? (
            <TabNav
              label={isStaff ? "Staff sections" : "Client sections"}
              Link={InPageTabLink}
              activeId={activeTab}
              items={tabs.map((tab) => ({
                id: tab.id,
                label: tab.label,
                href: tabHref(tab.id),
                ...(tab.count != null ? { count: tab.count } : {}),
              }))}
            />
          ) : null
        }
      >
        <DetailColumns railLabel="Account context" rail={rail}>
          {tabs.find((tab) => tab.id === activeTab)?.content}
        </DetailColumns>
      </DetailPage>
      {actions.dialogs}
    </>
  );
}
