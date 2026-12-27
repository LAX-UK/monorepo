// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { fetchAdminJson, loadAdminSession, redirect } = vi.hoisted(() => ({
  fetchAdminJson: vi.fn(),
  loadAdminSession: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`);
  }),
}));
vi.mock("@/server/application/load-admin-data", () => ({ fetchAdminJson, loadAdminSession }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/components/artworks/artwork-list.client", () => ({ ArtworkList: () => null }));
vi.mock("@/components/admin-retry-button.client", () => ({ AdminRetryButton: () => null }));

const { default: ArtworksPage } = await import("./page");

async function open() {
  // The page wraps an async body in the list's loading boundary; run the body itself.
  const boundary = (await ArtworksPage({ searchParams: Promise.resolve({}) })) as ReactElement<{
    children: ReactElement<{ params: object }>;
  }>;
  const body = boundary.props.children;
  render((await (body.type as (props: object) => Promise<ReactElement>)(body.props)) as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  loadAdminSession.mockResolvedValue({ status: "ok", data: { capabilities: ["order.read"] } });
});

describe("Artworks list › no access", () => {
  it("tells a role the read refuses that it cannot open the list", async () => {
    fetchAdminJson.mockResolvedValue({ status: "forbidden" });
    await open();
    expect(screen.getByRole("heading", { name: "Artworks" })).toBeInTheDocument();
    expect(screen.getByText("You don’t have access to Artworks")).toBeInTheDocument();
    expect(screen.getByText(/Opening artworks needs catalogue access/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to LAX Admin home" })).toHaveAttribute(
      "href",
      "/overview",
    );
  });

  it("sends a signed-out person to sign in", async () => {
    fetchAdminJson.mockResolvedValue({ status: "unauthorized" });
    await expect(open()).rejects.toThrow("redirect:/login");
  });
});
