import { shellRolePillLabel } from "@/lib/shell/shell-role-pill-label";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AccountRolePill } from "./account-role-pill";
import { appShellRoleMeta } from "./app-shell-role-meta";

describe("AccountRolePill", () => {
  it("draws a client as the neutral status badge", () => {
    render(<AccountRolePill user={{ role: "client", staffRole: null }} />);
    expect(screen.getByText("Client").closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "neutral",
    );
  });

  it("draws staff in the neutral tone too: the label, not the colour, says the role", () => {
    render(<AccountRolePill user={{ role: "staff", staffRole: null }} />);
    expect(screen.getByText("Staff").closest("[data-tone]")).toHaveAttribute(
      "data-tone",
      "neutral",
    );
  });

  it("draws a finance staff member in the neutral tone", () => {
    render(<AccountRolePill user={{ role: "staff", staffRole: "finance" }} />);
    const pill = screen.getByText(shellRolePillLabel({ role: "staff", staffRole: "finance" }));
    expect(pill.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });

  it("keeps every role on the neutral tone, never a raw colour class", () => {
    expect(Object.values(appShellRoleMeta).map((meta) => meta.tone)).toEqual([
      "neutral",
      "neutral",
      "neutral",
    ]);
  });
});
