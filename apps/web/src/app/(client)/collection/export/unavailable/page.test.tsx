import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const requireAuthenticatedUser = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/guards.server", () => ({ requireAuthenticatedUser }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/collection/export/unavailable",
}));
vi.mock("@/components/layout/set-mobile-shell-title", () => ({ SetMobileShellTitle: () => null }));

import CollectionExportUnavailablePage from "./page";

describe("CollectionExportUnavailablePage", () => {
  it("explains the failure in the workspace and retries the same file", async () => {
    render(
      await CollectionExportUnavailablePage({
        searchParams: Promise.resolve({ scope: "view", q: "Hepworth" }),
      }),
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "We couldn't prepare this export" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute(
      "href",
      "/collection/export?scope=view&q=Hepworth",
    );
    expect(screen.getByRole("link", { name: "Contact client services" })).toBeInTheDocument();
    expect(requireAuthenticatedUser).toHaveBeenCalledWith({
      shell: "client",
      loginNext: "/collection/export?scope=view&q=Hepworth",
    });
  });
});
