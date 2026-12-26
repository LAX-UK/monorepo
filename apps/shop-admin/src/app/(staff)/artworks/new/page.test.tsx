// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAdminJson, loadAdminSession, redirect, editor } = vi.hoisted(() => ({
  fetchAdminJson: vi.fn(),
  loadAdminSession: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  editor: vi.fn((_props: Record<string, unknown>) => null),
}));
vi.mock("@/server/application/load-admin-data", () => ({ fetchAdminJson, loadAdminSession }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/components/artworks/artwork-editor.client", () => ({ ArtworkEditor: editor }));
vi.mock("@/components/admin-retry-button.client", () => ({ AdminRetryButton: () => null }));

const { default: NewArtworkPage } = await import("./page");

async function open() {
  render(await NewArtworkPage({ searchParams: Promise.resolve({}) }));
}

const signedInAs = (capabilities: string[]) =>
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("New artwork › no access", () => {
  it("tells a role that can read artworks but not write them that it cannot add one", async () => {
    signedInAs(["catalogue.read"]);
    await open();
    expect(screen.getByRole("heading", { name: "New artwork" })).toBeInTheDocument();
    expect(screen.getByText("You don’t have access to New artwork")).toBeInTheDocument();
    expect(editor).not.toHaveBeenCalled();
  });

  it("opens the editor for a role that can write", async () => {
    signedInAs(["catalogue.read", "catalogue.write"]);
    await open();
    expect(editor).toHaveBeenCalled();
    expect(screen.queryByText("You don’t have access to New artwork")).not.toBeInTheDocument();
  });

  it("sends a signed-out person to sign in", async () => {
    loadAdminSession.mockResolvedValue({ status: "unauthorized" });
    await expect(open()).rejects.toThrow("redirect:/login");
  });
});
