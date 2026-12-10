import type { SellingTool } from "@/server/domain/selling/selling-access";
// @vitest-environment jsdom
import { buildEditionsPage } from "@/server/domain/selling/selling-editions.vm";
import { cleanup, render, screen } from "@testing-library/react";
import type * as React from "react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  redirect: vi.fn(),
}));
const loadSellingPage = vi.fn();
vi.mock("@/server/application/load-selling", () => ({
  loadSellingPage: (tool: SellingTool) => loadSellingPage(tool),
}));
const laxArtPublicUrl = { value: "https://lax.art" as string | undefined };
vi.mock("@/server/container", () => ({
  getLaxAccountContainer: () => ({ config: { laxArtPublicUrl: laxArtPublicUrl.value } }),
}));
// The shell reads the session; the states inside it are what these tests are about.
vi.mock("./account-shell", () => ({
  AccountShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

const { AccountUnavailableState } = await import("./account-unavailable");
const { SellingNoAccessState } = await import("./selling/selling-no-access");
const { openSellingPage } = await import("./selling/selling-page");
const { SellingEditions } = await import("./selling/selling-editions");

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not paint, so contrast is checked in the browser captures.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}

afterEach(() => {
  cleanup();
  loadSellingPage.mockReset();
});

describe("AccountUnavailableState", () => {
  it("is the lax askew page state, with the page's h1 and a plain Try again link", () => {
    const { container } = render(
      <main>
        <AccountUnavailableState retryHref="/account/portfolio" />
      </main>,
    );
    expect(
      container.querySelector("[data-empty-state='askew'][data-layout='page']"),
    ).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "We can’t reach your account right now",
    );
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(
      "/account/portfolio",
    );
    expect(container.textContent).not.toMatch(/please|'/i);
  });

  it("is not announced, since the page loads with it", () => {
    render(<AccountUnavailableState retryHref="/account" />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <main>
        <AccountUnavailableState retryHref="/account" />
      </main>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("SellingNoAccessState", () => {
  it.each([
    ["editions", "Editions"],
    ["sales", "Sales"],
    ["payouts", "Payouts"],
    ["artworks", "Artworks"],
  ] as const)("names the %s page, says who it is for and goes back to Home", (tool, page) => {
    render(<SellingNoAccessState tool={tool} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      `You don't have access to ${page}`,
    );
    expect(screen.getByText(/^This page (is for|shows)/)).not.toBeNull();
    expect(screen.getByRole("link", { name: "Back to Home" }).getAttribute("href")).toBe(
      "/account",
    );
  });

  it("tells someone with no application how to start one, not that they lack access", () => {
    const { container } = render(
      <SellingNoAccessState tool="application" applyHref="https://lax.art/for-artists/apply" />,
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your artist application");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("No application yet");
    expect(container.textContent).not.toMatch(/access/i);
    expect(container.querySelector("[data-empty-state='easel']")).not.toBeNull();
    expect(screen.getByRole("link", { name: "Apply on lax art" }).getAttribute("href")).toBe(
      "https://lax.art/for-artists/apply",
    );
  });

  it("leaves out the apply link when lax art is not configured", () => {
    render(<SellingNoAccessState tool="application" />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("No application yet");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it.each(["sales", "application"] as const)("has no axe violations (%s)", async (tool) => {
    const { container } = render(
      <main>
        <SellingNoAccessState tool={tool} applyHref="https://lax.art/for-artists/apply" />
      </main>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("openSellingPage", () => {
  it("shows the no-access state instead of sending someone without the role Home", async () => {
    loadSellingPage.mockResolvedValue({ status: "forbidden" });
    const opened = await openSellingPage("payouts");
    expect("instead" in opened).toBe(true);
    if (!("instead" in opened)) return;
    render(opened.instead as React.ReactElement);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "You don't have access to Payouts",
    );
  });

  it("shows someone with no application the page's own empty state, linking to lax art", async () => {
    loadSellingPage.mockResolvedValue({ status: "forbidden" });
    const opened = await openSellingPage("application");
    if (!("instead" in opened)) throw new Error("expected a state to show instead");
    render(opened.instead as React.ReactElement);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Your artist application");
    expect(screen.getByRole("link", { name: "Apply on lax art" }).getAttribute("href")).toBe(
      "https://lax.art/for-artists/apply",
    );
  });

  it("shows the unavailable state when the session store is down", async () => {
    loadSellingPage.mockResolvedValue({ status: "unavailable" });
    const opened = await openSellingPage("sales");
    if (!("instead" in opened)) throw new Error("expected a state to show instead");
    render(opened.instead as React.ReactElement);
    expect(screen.getByRole("link", { name: "Try again" }).getAttribute("href")).toBe(
      "/account/selling/sales",
    );
  });
});

describe("Account empty states", () => {
  it("use lax EmptyState in a card, not the old centred dashed box", () => {
    const { container } = render(<SellingEditions page={buildEditionsPage([], [])} />);
    const state = container.querySelector("[data-empty-state='easel']");
    expect(state).not.toBeNull();
    expect(state?.className).toContain("rounded-lax-card");
    expect(state?.className).toContain("border-border-hairline");
    expect(container.querySelector(".border-dashed")).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("No editions to sell yet");
  });
});
