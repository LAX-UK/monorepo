import type { OrganisationBannerView } from "@/lib/presenters/organisation-state/organisation-state-copy";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OrganisationStateBanner } from "./organisation-state-banner";

vi.mock("./account-switch-link", () => ({ AccountSwitchLink: "a" }));

const banner = (kind: OrganisationBannerView["kind"]): OrganisationBannerView => ({
  kind,
  title: "Title.",
  line: "A line.",
  action: null,
  message: null,
});

describe("OrganisationStateBanner", () => {
  it.each([
    ["info", "info"],
    ["attention", "warning"],
    ["blocked", "danger"],
  ] as const)("shows %s as the %s tone", (kind, tone) => {
    render(<OrganisationStateBanner banner={banner(kind)} />);
    expect(screen.getByTestId("organisation-state-banner")).toHaveAttribute("data-tone", tone);
  });
});
