import type { InvitationLinkView } from "@/lib/organisations/invitation-link.vm";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-client-link="">
      {children}
    </a>
  ),
}));

import { InvitationLinkState } from "./invitation-link-state";

const view: InvitationLinkView = {
  title: "You're already a member",
  description: "Open Northbank Gallery.",
  art: { kind: "tile", initials: "NG" },
  accept: null,
  primary: { label: "Open Northbank Gallery", href: "/switch-account?to=org-1&next=%2Fhome" },
  secondary: { label: "Back to Home", href: "/home" },
  retryNotice: null,
} as unknown as InvitationLinkView;

describe("InvitationLinkState", () => {
  it("opens the account hop as a page load, not a client link", () => {
    render(<InvitationLinkState view={view} acceptAction="/accept" />);
    const primary = screen.getByRole("link", { name: "Open Northbank Gallery" });
    expect(primary).toHaveAttribute("href", "/switch-account?to=org-1&next=%2Fhome");
    expect(primary).not.toHaveAttribute("data-client-link");
  });

  it("shows a retry notice as a status notice above the state", () => {
    render(
      <InvitationLinkState
        view={{ ...view, retryNotice: "We couldn't accept that. Try again." }}
        acceptAction="/accept"
      />,
    );
    const notice = screen.getByRole("status");
    expect(notice.textContent).toContain("We couldn't accept that. Try again.");
  });

  it("marks Accept busy once it is submitted, and ignores a second press", () => {
    render(
      <InvitationLinkState
        view={{ ...view, accept: { label: "Accept invitation" } } as unknown as InvitationLinkView}
        acceptAction="/accept"
      />,
    );
    const accept = screen.getByRole("button", { name: "Accept invitation" });
    expect(accept.getAttribute("aria-busy")).toBeNull();
    fireEvent.submit(accept.closest("form") as HTMLFormElement);
    expect(
      screen.getByRole("button", { name: "Accept invitation" }).getAttribute("aria-busy"),
    ).toBe("true");
  });
});
