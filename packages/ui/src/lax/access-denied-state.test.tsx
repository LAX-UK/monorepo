import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as older from "../components/ui/access-denied-state.js";
import { AccessDeniedState, accessDeniedLine, accessDeniedTitle } from "./access-denied-state.js";

describe("lax AccessDeniedState", () => {
  it("is the older component, so its props and copy do not change", () => {
    expect(AccessDeniedState).toBe(older.AccessDeniedState);
    expect(accessDeniedTitle).toBe(older.accessDeniedTitle);
    expect(accessDeniedLine).toBe(older.accessDeniedLine);
  });

  it("names the page and who can open it", () => {
    render(<AccessDeniedState page="Payouts" openedBy="Owners and finance" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "You don't have access to Payouts",
    );
    expect(
      screen.getByText(
        "Owners and finance can open it. Ask one of them if you need something here.",
      ),
    ).toBeTruthy();
  });

  it("reads without a page name", () => {
    expect(accessDeniedTitle(null)).toBe("You don't have access");
  });
});
