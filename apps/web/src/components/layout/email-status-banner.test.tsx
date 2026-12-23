import type { SessionUser } from "@/lib/data/contracts";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EmailStatusBanner } from "./email-status-banner";

vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));
vi.mock("@/components/auth/send-verification-email-button", () => ({
  SendVerificationEmailButton: ({ label }: { label: string }) => (
    <button type="button">{label}</button>
  ),
}));

const user = (over: Partial<SessionUser>) =>
  ({ id: "u1", email: "a@example.com", emailVerified: true, ...over }) as SessionUser;

describe("EmailStatusBanner", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("shows an unverified email as an info notice with the resend action", () => {
    render(<EmailStatusBanner user={user({ emailVerified: false })} />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveAttribute("data-tone", "info");
    expect(screen.getByRole("button", { name: "Send a new link" })).toBeInTheDocument();
  });

  it("shows a bounced address as a danger notice with the update link", () => {
    render(<EmailStatusBanner user={user({ emailStatus: "bounced" })} />);
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "danger");
    expect(screen.getByRole("link", { name: "Update your email address" })).toBeInTheDocument();
  });

  it("closes for the session and remembers it", () => {
    const { container } = render(<EmailStatusBanner user={user({ emailVerified: false })} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(container).toBeEmptyDOMElement();
    expect(window.sessionStorage.length).toBe(1);
  });

  it("renders nothing for a verified address", () => {
    const { container } = render(<EmailStatusBanner user={user({})} />);
    expect(container).toBeEmptyDOMElement();
  });
});
