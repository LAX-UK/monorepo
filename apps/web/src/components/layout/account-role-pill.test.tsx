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

  it("draws staff in the info tone", () => {
    render(<AccountRolePill user={{ role: "staff", staffRole: null }} />);
    expect(screen.getByText("Staff").closest("[data-tone]")).toHaveAttribute("data-tone", "info");
  });

  it("keeps every role on a status tone, never a raw colour class", () => {
    expect(Object.values(appShellRoleMeta).map((meta) => meta.tone)).toEqual([
      "neutral",
      "info",
      "success",
    ]);
  });
});
