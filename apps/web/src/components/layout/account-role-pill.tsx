import type { SessionUser } from "@/lib/data/contracts";
import { sessionUserToShellRole } from "@/lib/shell/session-user-shell-role";
import { shellRolePillLabel } from "@/lib/shell/shell-role-pill-label";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import { appShellRoleMeta } from "./app-shell-role-meta";

/** The signed-in person's role ("Client", or their staff role) as the account menus show it. */
export function AccountRolePill({
  user,
  className,
}: {
  user: Pick<SessionUser, "role" | "staffRole">;
  className?: string;
}) {
  const roleMeta = appShellRoleMeta[sessionUserToShellRole(user)];
  return (
    <StatusBadge tone={roleMeta.tone} shape="dot" {...(className ? { className } : {})}>
      {shellRolePillLabel(user)}
    </StatusBadge>
  );
}
