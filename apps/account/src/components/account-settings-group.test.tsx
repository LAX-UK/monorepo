import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountSettingsGroup } from "./account-settings-group";

describe("AccountSettingsGroup", () => {
  it("renders the label as an h2 in sentence case and each row as a link", () => {
    const html = renderToStaticMarkup(
      <AccountSettingsGroup
        group={{
          id: "sign-in",
          label: "Signing in",
          rows: [{ title: "Password", subtitle: "Change it", href: "/p" }],
        }}
      />,
    );
    expect(html).toContain('id="group-sign-in"');
    expect(html).toContain("<h2");
    expect(html).toContain("Signing in");
    expect(html).not.toContain("uppercase");
    expect(html).toContain('href="/p"');
    expect(html).toContain("Change it");
  });

  it("shows the footer, with product names marked, only when the group has one", () => {
    const withFooter = renderToStaticMarkup(
      <AccountSettingsGroup
        group={{ id: "g", label: "Payouts", footer: "Set up lax bid payouts.", rows: [] }}
      />,
    );
    expect(withFooter).toContain('data-product="bid"');
    const without = renderToStaticMarkup(
      <AccountSettingsGroup group={{ id: "g", label: "Payouts", rows: [] }} />,
    );
    expect(without).not.toContain("<p");
  });
});
