import { AccountChromeProvider } from "@/components/layout/account-switcher/account-chrome-context";
import type { AccountOption } from "@/lib/navigation/account-switcher-model";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardNotFound } from "./dashboard-not-found";

const personal: AccountOption = {
  id: "me",
  kind: "personal",
  name: "Personal",
  detail: "Jane Smith",
  initials: "JS",
  current: true,
  underReview: false,
};
const gallery: AccountOption = {
  id: "org-1",
  kind: "organisation",
  name: "Northbank Gallery",
  detail: "Viewer",
  initials: "NG",
  current: true,
  underReview: false,
};

function renderAs(current: AccountOption) {
  render(
    <AccountChromeProvider account={{ current, switcher: null }}>
      <DashboardNotFound />
    </AccountChromeProvider>,
  );
}

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("DashboardNotFound", () => {
  it("is the family not-found page, in the family voice (IDS-33, CSW-45)", () => {
    renderAs(personal);
    expect(screen.getByRole("heading", { level: 1, name: "We can’t find that page" })).toBeTruthy();
    expect(screen.queryByText("404 · Bid")).toBeNull();
    expect(screen.queryByText(/That page doesn't exist/)).toBeNull();
    expect(screen.getByRole("link", { name: "Search lots" })).toHaveAttribute("href", "/search");
  });

  it("has no axe violations", async () => {
    renderAs(personal);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("leads back to My bids for a personal account", () => {
    renderAs(personal);
    expect(screen.getByRole("link", { name: "Back to My bids" })).toHaveAttribute("href", "/bids");
  });

  it("leads back to Home, never My bids, inside an organisation", () => {
    renderAs(gallery);
    expect(screen.getByRole("link", { name: "Back to Home" })).toHaveAttribute("href", "/home");
    expect(screen.queryByText(/My bids/)).toBeNull();
  });
});
