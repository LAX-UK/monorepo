import type { IStaffRoleAssignmentReader, IUserRepository } from "@auction/persistence/interfaces";
import { type UserRole, roleHasCapability } from "@auction/types";

export type InviterStanding = {
  /** Holds `user.invite` today. */
  mayInvite: boolean;
  name: string | null;
};

/**
 * Whether a person may invite others to the platform, read from the access they hold now.
 * The one rule behind sending an invitation and behind accepting one: an invitation carries its
 * sender's authority only for as long as the sender still holds it.
 */
export class InviterAuthority {
  constructor(
    private readonly users: Pick<IUserRepository, "findById">,
    private readonly staffRoles: Pick<IStaffRoleAssignmentReader, "listActiveRoles">,
  ) {}

  async standing(userId: string, now: Date = new Date()): Promise<InviterStanding> {
    const user = await this.users.findById(userId);
    const role = (user?.role ?? "client") as UserRole;
    const staff = role === "staff" ? await this.staffRoles.listActiveRoles(userId, now) : [];
    return { mayInvite: roleHasCapability(role, "user.invite", staff), name: user?.name ?? null };
  }
}
