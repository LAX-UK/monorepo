import type { LaxShopStaffRole, StaffRoleAssignment } from "@auction/types";

/**
 * LAX Admin roles as Bid admin sees them. LAX Admin owns the assignments; Bid reads them from the
 * trigger-maintained directory and asks for changes with `lax.staff_access.*` events, which LAX
 * Admin applies. Bid admin is where staff are managed, so it checks the role rules before asking.
 */

/** One LAX Admin role a person holds or held, as the directory mirrors it. */
export type LaxAdminRoleAssignmentRecord = StaffRoleAssignment<LaxShopStaffRole> & {
  readonly id: string;
  readonly subjectId: string;
  readonly grantedBySubjectId: string | null;
  readonly grantedAt: Date;
  readonly reason: string | null;
  readonly endRecordedAt: Date | null;
  /** The Bid request that gave it, once LAX Admin has applied it. */
  readonly grantedEventId: number | null;
  /** The Bid request that ended it, once LAX Admin has applied it. */
  readonly endedEventId: number | null;
};

/** A change Bid asked LAX Admin to make: one role given, or one taken away. */
export type LaxAdminRoleRequest = {
  readonly eventId: number;
  readonly at: Date;
  readonly subjectId: string;
  readonly kind: "assign" | "remove";
  readonly role: LaxShopStaffRole;
  readonly endsAt: Date | null;
};

export interface ILaxAdminRoleReader {
  /** The person's assignments not ended at `now`: in force, or starting later. */
  listCurrent(subjectId: string, now: Date): Promise<LaxAdminRoleAssignmentRecord[]>;
  /**
   * Whether the person has any assignment not ended at `now`, whatever its role name: a role LAX
   * Admin added after this release counts too, so a check that asks "is this person staff?" fails
   * closed instead of reading such a person as a client.
   */
  holdsAnyCurrent(subjectId: string, now: Date): Promise<boolean>;
  /** Which of `subjectIds` hold any assignment not ended at `now`, in one read. */
  holdingAnyCurrent(subjectIds: readonly string[], now: Date): Promise<ReadonlySet<string>>;
  /** Everyone's assignments not ended at `now`, for the access review. */
  listAllCurrent(now: Date): Promise<LaxAdminRoleAssignmentRecord[]>;
  /**
   * People other than `subjectId` who keep LAX Admin covered at `now`: Administrators in force
   * whose grant has no end date or ends beyond the cover horizon, and who are not already asked
   * to lose the role. A removal counts as asked until LAX Admin has applied it or refused it. The
   * one count behind both the quick check and the writer's check under its lock.
   */
  countOtherActiveAdministrators(subjectId: string, now: Date): Promise<number>;
  /** People holding the LAX Admin Administrator role at `now`. */
  listActiveAdministratorIds(now: Date): Promise<string[]>;
  /**
   * The person's role requests LAX Admin has not settled, newest first: not yet delivered to it,
   * or delivered and still waiting or retrying. Applied and refused requests are not listed.
   */
  listOpenRequests(subjectId: string): Promise<LaxAdminRoleRequest[]>;
}

export type NewLaxAdminRoleGrant = {
  readonly subjectId: string;
  readonly role: LaxShopStaffRole;
  readonly endsAt: Date | null;
  readonly reason: string;
  readonly actorSubjectId: string;
};

export type NewLaxAdminRoleRemoval = {
  readonly subjectId: string;
  readonly role: LaxShopStaffRole;
  readonly reason: string;
  readonly actorSubjectId: string;
};

/** The removal would leave LAX Admin without an administrator; nothing was written. */
export class LaxLastAdministratorRefused extends Error {
  constructor() {
    super("lax_admin_role_removal_refused:last_administrator");
    this.name = "LaxLastAdministratorRefused";
  }
}

/** Requests to LAX Admin, each written as one `lax.staff_access.*` event. */
export interface ILaxAdminRoleRequestWriter {
  requestGrant(grant: NewLaxAdminRoleGrant): Promise<void>;
  /**
   * Asks for a role to be taken away. Removing the Administrator role counts the other
   * administrators in the same transaction, under a lock shared by every such request, and throws
   * `LaxLastAdministratorRefused` when none would be left.
   */
  requestRemoval(removal: NewLaxAdminRoleRemoval): Promise<void>;
}

/** A LAX Admin role whose end date passed and whose end Bid asked LAX Admin to record. */
export type LaxAdminRoleEnd = {
  readonly assignmentId: string;
  readonly subjectId: string;
  readonly role: LaxShopStaffRole;
  readonly endedAt: Date;
};

/**
 * The daily expiry of LAX Admin roles, serialised so a run, or two at once, asks for each end only
 * once: the request is written in the same transaction that finds the end still unasked.
 */
export interface ILaxAdminRoleExpiryRequests {
  /** Asks LAX Admin to record up to `limit` ends that passed by `now`; returns what was asked. */
  requestDueEnds(now: Date, limit: number): Promise<LaxAdminRoleEnd[]>;
}
