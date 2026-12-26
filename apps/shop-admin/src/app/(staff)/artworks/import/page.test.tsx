// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadAdminSession, redirect, form } = vi.hoisted(() => ({
  loadAdminSession: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  form: vi.fn(() => null),
}));
vi.mock("@/server/application/load-admin-data", () => ({ loadAdminSession }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/components/artworks/import-artwork-form.client", () => ({ ImportArtworkForm: form }));
vi.mock("@/components/admin-breadcrumbs", () => ({ AdminBreadcrumbs: () => null }));
vi.mock("@/components/admin-retry-button.client", () => ({ AdminRetryButton: () => null }));

const { default: ImportArtworkPage } = await import("./page");

const signedInAs = (capabilities: string[]) =>
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Import artwork › no access", () => {
  it("tells a role without catalogue.write that it cannot import", async () => {
    signedInAs(["catalogue.read"]);
    render(await ImportArtworkPage());
    expect(screen.getByRole("heading", { name: "Import artwork" })).toBeInTheDocument();
    expect(screen.getByText("You don’t have access to Import artwork")).toBeInTheDocument();
    expect(form).not.toHaveBeenCalled();
  });

  it("tells a person whose session could not be read that it cannot import", async () => {
    loadAdminSession.mockResolvedValue({ status: "failed" });
    render(await ImportArtworkPage());
    expect(screen.getByText("You don’t have access to Import artwork")).toBeInTheDocument();
  });

  it("sends a signed-out person to sign in", async () => {
    loadAdminSession.mockResolvedValue({ status: "unauthorized" });
    await expect(ImportArtworkPage()).rejects.toThrow("redirect:/login");
  });
});
