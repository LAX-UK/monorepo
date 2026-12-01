import type { AppShellRole } from "@/lib/shell/session-user-shell-role";
import type { StatusBadgeTone } from "@auction/ui/lax/status-badge";

export type AppShellRoleMeta = {
  label: string;
  workspaceLabel: string;
  /** The status badge tone the role is drawn in. */
  tone: StatusBadgeTone;
};

export const appShellRoleMeta: Record<AppShellRole, AppShellRoleMeta> = {
  client: {
    label: "Client",
    workspaceLabel: "Client",
    tone: "neutral",
  },
  platform: {
    label: "Staff",
    workspaceLabel: "Admin",
    tone: "info",
  },
  finance: {
    label: "Finance",
    workspaceLabel: "Finance",
    tone: "success",
  },
};
