import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AcceptStaffInvitationPage from "./page";

vi.mock("@/lib/auth/invite-preview.server", () => ({
  fetchInvitePreview: vi.fn(async () => ({
    ok: true,
    preview: { email: "new@example.com", grants: [] },
  })),
}));
vi.mock("@/lib/data/http/session.server", () => ({
  getServerSessionUser: vi.fn(async () => null),
}));
vi.mock("@/components/auth/auth-layout", () => ({
  AuthLayout: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <section aria-label={title}>{children}</section>
  ),
}));

describe("invitation accept page, signed out (CSW-111)", () => {
  it("offers Create account, the same words as every other product", async () => {
    render(await AcceptStaffInvitationPage({ params: Promise.resolve({ token: "tok" }) }));
    expect(screen.getByRole("link", { name: "Sign in to accept" })).toBeInTheDocument();
    const create = screen.getByRole("link", { name: "Create account" });
    expect(create.getAttribute("href")).toContain("intent=signup");
    expect(screen.queryByText(/create a lax account/i)).toBeNull();
  });
});
