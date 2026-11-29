import type { UserStaffRole } from "../user.js";
import type { StaffRoleAssignment } from "./staff-role-assignment.js";
import {
  type ForbiddenStaffRoleCombination as AnyForbiddenStaffRoleCombination,
  type StaffRoleAssignmentCheck as AnyStaffRoleAssignmentCheck,
  type StaffRoleChange as AnyStaffRoleChange,
  type StaffRoleSetCheck as AnyStaffRoleSetCheck,
  type StaffRosterFacts,
  createStaffRoleRules,
} from "./staff-role-rule-engine.js";

export type { StaffRoleAssignmentRefusal, StaffRosterFacts } from "./staff-role-rule-engine.js";

/** The role that holds every permission; Bid must always keep at least one active holder. */
export const ADMINISTRATOR_STAFF_ROLE: UserStaffRole = "administrator";

/**
 * Whether a person may change their own staff roles: only an Administrator may. Anyone else who
 * has been given role management still cannot give themselves, or take from themselves, a role.
 * `activeRoles` are the roles the person holds right now.
 */
export function mayChangeOwnStaffRoles(activeRoles: readonly UserStaffRole[]): boolean {
  return activeRoles.includes(ADMINISTRATOR_STAFF_ROLE);
}

/**
 * Whether an account counts as staff for the sign-in protection rules. `role` alone is not
 * enough: someone who holds only LAX Admin roles has no Bid staff profile and reads as a client,
 * so the account also counts as staff when it holds any Bid staff role or any LAX Admin
 * assignment not yet ended. The rule fails closed.
 */
export function accountCountsAsStaff(account: {
  role: string;
  staffRoles?: readonly string[] | undefined;
  holdsLaxAdminRole: boolean;
}): boolean {
  return (
    account.role === "staff" || (account.staffRoles?.length ?? 0) > 0 || account.holdsLaxAdminRole
  );
}

/**
 * Whether the actor may suspend or restore a staff account: only an administrator may, however
 * much user moderation they otherwise hold. `actorRoles` are the roles the actor holds right now.
 */
export function mayModerateStaffAccounts(
  actorRoles: readonly UserStaffRole[] | undefined,
): boolean {
  return actorRoles?.includes(ADMINISTRATOR_STAFF_ROLE) ?? false;
}

export type ForbiddenStaffRoleCombination = AnyForbiddenStaffRoleCombination<UserStaffRole>;
export type StaffRoleChange = AnyStaffRoleChange<UserStaffRole>;
export type StaffRoleAssignmentCheck = AnyStaffRoleAssignmentCheck<UserStaffRole>;
export type StaffRoleSetCheck = AnyStaffRoleSetCheck<UserStaffRole>;

/**
 * Roles one person may not hold at the same time in Bid admin. Each rule reads both ways. Add a
 * rule here rather than checking roles at call sites.
 */
export const FORBIDDEN_STAFF_ROLE_COMBINATIONS: readonly ForbiddenStaffRoleCombination[] = [
  {
    role: "administrator",
    with: "any",
    why: "The administrator role already holds every permission.",
  },
  {
    role: "read_only",
    with: "any",
    why: "Read-only access stays read-only; any other role would widen it.",
  },
  {
    role: "finance",
    with: ["compliance"],
    why: "Moving money and clearing compliance checks are kept with different people.",
  },
];

/** Bid admin's role rules, from the shared engine. */
export const BID_STAFF_ROLE_RULES = createStaffRoleRules<UserStaffRole>({
  administratorRole: ADMINISTRATOR_STAFF_ROLE,
  forbidden: FORBIDDEN_STAFF_ROLE_COMBINATIONS,
});

/** The rule that keeps `a` and `b` apart, or null when one person may hold both. */
export function forbiddenStaffRoleCombination(
  a: UserStaffRole,
  b: UserStaffRole,
): ForbiddenStaffRoleCombination | null {
  return BID_STAFF_ROLE_RULES.forbiddenCombination(a, b);
}

/** Whether one person may not hold `a` and `b` at the same time. */
export function isForbiddenStaffRoleCombination(a: UserStaffRole, b: UserStaffRole): boolean {
  return BID_STAFF_ROLE_RULES.isForbiddenCombination(a, b);
}

/**
 * Whether a person whose Bid assignments are `current` may take the `requested` change at `now`:
 * no role twice in the same period, no forbidden combination in an overlapping period, and never
 * the removal of the last active administrator.
 */
export function checkStaffRoleAssignment(
  current: readonly StaffRoleAssignment[],
  requested: StaffRoleChange,
  now: Date,
  roster: StaffRosterFacts,
): StaffRoleAssignmentCheck {
  return BID_STAFF_ROLE_RULES.check(current, requested, now, roster);
}

/** Whether one person may be given every Bid role in `roles` at once, as an invitation does. */
export function checkStaffRoleSet(roles: readonly UserStaffRole[]): StaffRoleSetCheck {
  return BID_STAFF_ROLE_RULES.checkSet(roles);
}
