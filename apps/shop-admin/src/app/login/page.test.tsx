// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadAdminSession, redirect } = vi.hoisted(() => ({
  loadAdminSession: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock("@/lib/admin-data.server", () => ({ loadAdminSession }));
vi.mock("next/navigation", () => ({ redirect }));

const { default: ShopAdminLoginPage } = await import("./page");

async function renderLogin(params: { returnTo?: string; error?: string }) {
  const ui = await ShopAdminLoginPage({ searchParams: Promise.resolve(params) }).type({
    searchParams: Promise.resolve(params),
  });
  render(ui);
}

describe("ShopAdminLoginPage", () => {
  beforeEach(() => {
    loadAdminSession.mockResolvedValue({ status: "unauthorized" });
    redirect.mockClear();
  });
  afterEach(cleanup);

  it("starts sign-in when there is no error", async () => {
    await expect(renderLogin({ returnTo: "/orders" })).rejects.toThrow(
      "redirect:/api/auth/login?returnTo=%2Forders",
    );
  });

  it("sends a signed-in person on when there is no error", async () => {
    loadAdminSession.mockResolvedValue({ status: "ok" });
    await expect(renderLogin({ returnTo: "/orders" })).rejects.toThrow("redirect:/orders");
  });

  it("never follows an outside returnTo", async () => {
    await expect(renderLogin({ returnTo: "https://evil.example/" })).rejects.toThrow(
      new Error("redirect:/api/auth/login?returnTo=%2Foverview"),
    );
  });

  it("shows the error and does not redirect when the session is ok", async () => {
    loadAdminSession.mockResolvedValue({ status: "ok" });
    await renderLogin({ error: "mfa_required", returnTo: "/orders" });
    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain(
      "Your lax staff account needs two-step verification.",
    );
  });

  it("shows the error as one announced notice with the same words and actions", async () => {
    await renderLogin({ error: "mfa_required", returnTo: "/orders" });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Your lax staff account needs two-step verification.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Two-step verification required",
    );
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      "/api/auth/login?returnTo=%2Forders",
    );
    const form = screen.getByRole("button", { name: "Use a different account" }).closest("form");
    expect(form?.getAttribute("method")).toBe("post");
    expect(form?.getAttribute("action")).toBe("/api/auth/switch-account?returnTo=%2Forders");
    expect(screen.getByText("mfa_required")).toBeTruthy();
  });

  it("hides the retry link when the view says so", async () => {
    await renderLogin({ error: "not_authorized" });
    expect(screen.queryByRole("link", { name: "Sign in again" })).toBeNull();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
