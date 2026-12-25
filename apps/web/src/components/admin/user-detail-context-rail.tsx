"use client";

import { ClientLaxAuctionsSection } from "@/components/admin/people/client-lax-auctions-section";
import { useStaffConfirm } from "@/components/admin/staff/use-staff-confirm";
import {
  type ClientLaxAuctionsView,
  HIDDEN_CLIENT_LAX_AUCTIONS,
} from "@/lib/admin/people/client-lax-auctions.vm";
import { startAdminImpersonationAfterLookup } from "@/lib/legal-entity/acting-context.actions";
import { organisationRoleLabel } from "@/lib/presenters/organisation-role/organisation-role-presentation";
import { EmptyState, Section, StaffButton, TextLink } from "@auction/staff-ui";
import type { LegalEntity, LegalEntityMemberRole } from "@auction/types";
import Link from "next/link";
import { useRouter } from "next/navigation";

/** An organisation the client belongs to, with their role in it. */
export type UserDetailOrganisation = Pick<LegalEntity, "id" | "displayName"> & {
  role?: LegalEntityMemberRole | null;
};

type Props = {
  legalEntities?: UserDetailOrganisation[];
  /** The viewer cannot browse organisations, so an empty list says nothing about the client. */
  organisationsDenied?: boolean;
  /** The LAX Auctions section, after Organisations. Hidden until recording has started. */
  laxAuctions?: ClientLaxAuctionsView;
};

const IMPERSONATION_FAILURES: Record<string, string> = {
  not_found: "That organisation no longer exists.",
  bad_request: "That organisation could not be found.",
};

/**
 * The side column of a client's page: the organisations the client belongs to, with their role,
 * and a way for staff to impersonate one to see LAX as that organisation does, then their LAX
 * Auctions sign-ins.
 */
export function UserDetailContextRail({
  legalEntities = [],
  organisationsDenied = false,
  laxAuctions = HIDDEN_CLIENT_LAX_AUCTIONS,
}: Props) {
  const router = useRouter();
  const confirm = useStaffConfirm();

  const impersonate = (entity: Pick<LegalEntity, "id" | "displayName">) =>
    confirm.ask({
      title: `Impersonate ${entity.displayName}?`,
      description:
        "You will use lax as this organisation until you stop impersonating. Do it only to help the client.",
      confirmLabel: "Impersonate",
      stepUpAction: "impersonate a seller",
      run: async () => {
        const result = await startAdminImpersonationAfterLookup(entity.id);
        if (result.ok) return { ok: true };
        return {
          ok: false,
          error:
            result.message ??
            IMPERSONATION_FAILURES[result.error] ??
            "Impersonation could not start. Try again.",
          errorCode: result.error,
        };
      },
      success: "Impersonation started",
      onSuccess: () => {
        router.push("/home");
        router.refresh();
      },
    });

  return (
    <>
      <Section
        title="Organisations"
        description="Organisations this client belongs to, with their role. Impersonate one to see lax as that organisation does."
        bodyClassName="p-0"
      >
        {organisationsDenied ? (
          <EmptyState
            headingLevel="h3"
            title="Organisations are not shown"
            description="Your role cannot view organisations, so they are not listed here."
          />
        ) : legalEntities.length === 0 ? (
          <EmptyState
            headingLevel="h3"
            title="No organisations"
            description="This client does not belong to one, so there is nothing to impersonate."
          />
        ) : (
          <ul className="divide-y divide-staff-line-subtle">
            {legalEntities.map((entity) => (
              <li
                key={entity.id}
                className="flex min-h-12 items-center justify-between gap-3 px-4 py-2"
              >
                <TextLink
                  href={`/admin/legal-entities/${encodeURIComponent(entity.id)}`}
                  Link={Link}
                >
                  {entity.displayName}
                </TextLink>
                {entity.role ? (
                  <span className="shrink-0 text-staff-xs text-staff-muted">
                    {organisationRoleLabel(entity.role)}
                  </span>
                ) : null}
                <StaffButton size="sm" variant="secondary" onClick={() => impersonate(entity)}>
                  Impersonate
                </StaffButton>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <ClientLaxAuctionsSection view={laxAuctions} />
      {confirm.dialog}
    </>
  );
}
