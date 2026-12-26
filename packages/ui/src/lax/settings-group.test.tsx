import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SettingsGroup } from "./index.js";

describe("SettingsGroup", () => {
  it("is a region named by its h2 label", () => {
    render(
      <SettingsGroup id="group-sign-in" label="Signing in">
        <li>Password</li>
      </SettingsGroup>,
    );
    const region = screen.getByRole("region", { name: "Signing in" });
    expect(region).toHaveAttribute("id", "group-sign-in");
    const heading = within(region).getByRole("heading", { level: 2, name: "Signing in" });
    expect(heading).toHaveAttribute("id", "group-sign-in-heading");
    expect(heading.className).not.toContain("uppercase");
  });

  it("puts the rows in a list card", () => {
    render(
      <SettingsGroup id="g" label="Help">
        <li>Contact support</li>
        <li>Terms</li>
      </SettingsGroup>,
    );
    expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows the footer note under the card when given", () => {
    render(
      <SettingsGroup id="g" label="Help" footer="Replies within a day.">
        <li>Contact support</li>
      </SettingsGroup>,
    );
    const note = screen.getByText("Replies within a day.");
    expect(note.tagName).toBe("P");
    expect(screen.getByRole("list").compareDocumentPosition(note)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("has no footer when none is given", () => {
    const { container } = render(
      <SettingsGroup id="g" label="Help">
        <li>Contact support</li>
      </SettingsGroup>,
    );
    expect(container.querySelector("p")).toBeNull();
  });
});
