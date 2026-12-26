// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAdminJson, loadAdminSession, redirect, notFound } = vi.hoisted(() => ({
  fetchAdminJson: vi.fn(),
  loadAdminSession: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
  notFound: vi.fn(() => {
    throw new Error("not-found");
  }),
}));
vi.mock("@/server/application/load-admin-data", () => ({ fetchAdminJson, loadAdminSession }));
vi.mock("@/server/application/load-bid-admin-url", () => ({ loadBidAdminUrl: async () => null }));
vi.mock("@/server/container", () => ({
  getShopAdminContainer: () => ({ config: { crmRecordUrlTemplate: null } }),
}));
vi.mock("next/navigation", () => ({ redirect, notFound }));
vi.mock("@/components/artworks/artwork-editor.client", () => ({ ArtworkEditor: () => null }));
vi.mock("@/components/admin-retry-button.client", () => ({ AdminRetryButton: () => null }));

const { default: ArtworkEditorPage } = await import("./page");

const ID = "0f0e0d0c-0b0a-4908-8706-000000000040";

async function open() {
  render(
    await ArtworkEditorPage({
      params: Promise.resolve({ artworkId: ID }),
      searchParams: Promise.resolve({}),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities: ["order.read"] } });
});

describe("Artwork record › no access", () => {
  it("tells a role the read refuses that it cannot open the artwork", async () => {
    fetchAdminJson.mockResolvedValue({ status: "forbidden" });
    await open();
    expect(screen.getByRole("heading", { name: "Artwork" })).toBeInTheDocument();
    expect(screen.getByText("You don’t have access to Artwork")).toBeInTheDocument();
  });

  it("sends a signed-out person to sign in", async () => {
    fetchAdminJson.mockResolvedValue({ status: "unauthorized" });
    await expect(open()).rejects.toThrow("redirect:/login");
  });
});
