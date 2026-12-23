import { type EntityCapability, entityActorCan } from "@auction/domain";
import type {
  ActiveMembership,
  ILegalEntityMemberRepository,
} from "@auction/persistence/interfaces";
import type { AppLogger } from "../../lib/logger.js";
import type { IAuthAuditPublisher } from "../interfaces/auth-audit-publisher.js";
import type {
  IIdentityTwoFactorPolicyClient,
  IdentityTwoFactorPolicyScope,
  IdentityTwoFactorPolicyView,
  IdentityTwoFactorRequirement,
} from "../interfaces/identity-issuer-client.js";

/** Recorded before Identity is asked, so a change that fails or is lost half way leaves a trace. */
const POLICY_CHANGE_REQUESTED_EVENT = "auth.two_factor_policy_change_requested";
/** Recorded once Identity has applied the change; this is the one Activity shows. */
const POLICY_CHANGED_EVENT = "auth.two_factor_policy_changed";

export type OrgPolicyActor = Pick<
  ActiveMembership,
  "userId" | "legalEntityId" | "role" | "isImpersonation"
>;

export type MemberTwoFactorStatus = { userId: string; twoFactorEnabled: boolean | null };

export class TwoFactorPolicyForbiddenError extends Error {
  constructor() {
    super("two_factor_policy_forbidden");
    this.name = "TwoFactorPolicyForbiddenError";
  }
}

/**
 * Bid decides who may change two-step verification policy; Identity stores and enforces
 * it (D35). Platform impersonation never changes an organisation's security settings.
 */
export class TwoFactorPolicyService {
  constructor(
    private readonly deps: {
      identity: Pick<
        IIdentityTwoFactorPolicyClient,
        | "readTwoFactorRequirement"
        | "readTwoFactorPolicy"
        | "writeTwoFactorPolicy"
        | "readTwoFactorStatuses"
      >;
      members: Pick<ILegalEntityMemberRepository, "listMembersWithUsers">;
      audit: IAuthAuditPublisher;
      log?: Pick<AppLogger, "error">;
    },
  ) {}

  readStaffPolicy(): Promise<IdentityTwoFactorPolicyView> {
    return this.deps.identity.readTwoFactorPolicy({ scope: "staff" });
  }

  async setStaffPolicy(actorUserId: string, required: boolean) {
    return this.writePolicy({ scope: "staff" }, actorUserId, required, "platform");
  }

  async readOrgPolicy(actor: OrgPolicyActor) {
    this.assertOrgCapability(actor, "entity.security.read");
    const [view, members] = await Promise.all([
      this.deps.identity.readTwoFactorPolicy(orgScope(actor)),
      this.memberStatuses(actor.legalEntityId),
    ]);
    return { ...view, members, canEdit: entityActorCan(actor, "entity.security.manage") };
  }

  async setOrgPolicy(actor: OrgPolicyActor, required: boolean) {
    this.assertOrgCapability(actor, "entity.security.manage");
    return this.writePolicy(orgScope(actor), actor.userId, required, actor.legalEntityId);
  }

  readMyRequirement(userId: string): Promise<IdentityTwoFactorRequirement> {
    return this.deps.identity.readTwoFactorRequirement(userId);
  }

  private async memberStatuses(legalEntityId: string): Promise<MemberTwoFactorStatus[]> {
    const members = await this.deps.members.listMembersWithUsers(legalEntityId);
    const userIds = [...new Set(members.map((member) => member.user.id))];
    const statuses = await this.deps.identity.readTwoFactorStatuses(userIds);
    return userIds.map((userId) => ({ userId, twoFactorEnabled: statuses.get(userId) ?? null }));
  }

  private assertOrgCapability(actor: OrgPolicyActor, capability: EntityCapability) {
    if (!entityActorCan(actor, capability)) throw new TwoFactorPolicyForbiddenError();
  }

  /**
   * Audited on both sides of the Identity call: a "requested" entry first, so the change is never
   * made without a record (and is not made at all when that record cannot be written), then an
   * "applied" entry. A failure of Identity leaves the request on record without the applied one;
   * a failure to write the applied entry is logged and the applied policy is still returned.
   */
  private async writePolicy(
    scope: IdentityTwoFactorPolicyScope,
    actorUserId: string,
    required: boolean,
    aggregateId: string,
  ) {
    const entry = {
      aggregateType: scope.scope === "staff" ? "platform" : "legal_entity",
      aggregateId,
      actorUserId,
      payload: {
        scope: scope.scope,
        required,
        ...(scope.scope === "org" ? { legalEntityId: scope.legalEntityId } : {}),
      },
    };
    await this.deps.audit.publish({ eventType: POLICY_CHANGE_REQUESTED_EVENT, ...entry });
    const view = await this.deps.identity.writeTwoFactorPolicy(scope, {
      required,
      actorSubjectId: actorUserId,
    });
    // Identity has applied the change and the request is on record; failing the call now would
    // tell the person it did not happen. Note the lost entry and return what Identity holds.
    try {
      await this.deps.audit.publish({ eventType: POLICY_CHANGED_EVENT, ...entry });
    } catch (error) {
      this.deps.log?.error(
        { err: error, scope: entry.payload.scope, aggregateId },
        "two-factor policy applied but its audit entry could not be written",
      );
    }
    return view;
  }
}

function orgScope(actor: OrgPolicyActor): IdentityTwoFactorPolicyScope {
  return { scope: "org", legalEntityId: actor.legalEntityId };
}
