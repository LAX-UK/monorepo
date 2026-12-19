// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const loadConnectAndInitialize = vi.fn(() => ({ update: vi.fn() }));
const readCssColor = vi.hoisted(() => vi.fn((_name: string, fallback: string) => fallback));

vi.mock("@auction/ui/lib/read-css-color", () => ({ readCssColor }));

vi.mock("@stripe/connect-js/pure", () => ({
  loadConnectAndInitialize: (...args: unknown[]) =>
    (loadConnectAndInitialize as (...a: unknown[]) => unknown)(...args),
}));
vi.mock("@stripe/react-connect-js", () => ({
  ConnectComponentsProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ConnectAccountOnboarding: () => <div>onboarding</div>,
  ConnectAccountManagement: () => <div>management</div>,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/server/application/selling-actions.server", () => ({
  createPayoutSessionAction: vi.fn(),
}));

const { PayoutAccountCard } = await import("./payout-account-card.client");

const ACCOUNT = {
  stage: "not_set_up",
  statusLabel: "Not set up",
  tone: "warning",
  title: "Bank details for payouts",
  description: "Add your bank details.",
  action: { label: "Set up payouts", surface: "onboarding" },
  publishableKey: "pk_test_123",
} as const;

afterEach(() => {
  cleanup();
  loadConnectAndInitialize.mockClear();
  readCssColor.mockReset();
  readCssColor.mockImplementation((_name, fallback) => fallback);
});

describe("PayoutAccountCard", () => {
  it("shows the payout status as a kit status badge in its tone", () => {
    render(<PayoutAccountCard account={ACCOUNT} />);
    expect(screen.getByText("Not set up").closest("[data-tone]")?.getAttribute("data-tone")).toBe(
      "warning",
    );
  });

  it("does not load Stripe Connect when it renders", () => {
    render(<PayoutAccountCard account={ACCOUNT} />);
    expect(screen.getByRole("button", { name: "Set up payouts" })).toBeTruthy();
    expect(loadConnectAndInitialize).not.toHaveBeenCalled();
  });

  it("loads Stripe Connect with the publishable key when payout setup opens", () => {
    render(<PayoutAccountCard account={ACCOUNT} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up payouts" }));
    expect(loadConnectAndInitialize).toHaveBeenCalledTimes(1);
    expect(loadConnectAndInitialize).toHaveBeenCalledWith(
      expect.objectContaining({ publishableKey: "pk_test_123" }),
    );
  });
});

describe("PayoutAccountCard Stripe appearance", () => {
  const appearanceOf = () =>
    (
      loadConnectAndInitialize.mock.calls[0] as unknown as [{ appearance: { variables: unknown } }]
    )[0].appearance.variables;

  it("uses the kit's light fallbacks where tokens cannot be read", () => {
    document.documentElement.classList.remove("dark");
    render(<PayoutAccountCard account={ACCOUNT} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up payouts" }));
    expect(appearanceOf()).toMatchObject({
      colorPrimary: "#0f766e",
      buttonPrimaryColorBackground: "#0f766e",
      buttonPrimaryColorBorder: "#0f766e",
      buttonPrimaryColorText: "#ffffff",
      colorBackground: "#ffffff",
      colorText: "#181a1a",
      colorDanger: "#b42318",
      borderRadius: "8px",
      fontFamily: "var(--font-body, system-ui, sans-serif)",
    });
  });

  it("uses the dark fallbacks when the page is dark", () => {
    document.documentElement.classList.add("dark");
    try {
      render(<PayoutAccountCard account={ACCOUNT} />);
      fireEvent.click(screen.getByRole("button", { name: "Set up payouts" }));
      expect(appearanceOf()).toMatchObject({
        colorPrimary: "#2dd4bf",
        buttonPrimaryColorBackground: "#14b8a6",
        buttonPrimaryColorBorder: "#14b8a6",
        buttonPrimaryColorText: "#000000",
        colorBackground: "#181a1a",
        colorText: "#ededeb",
      });
    } finally {
      document.documentElement.classList.remove("dark");
    }
  });

  it("sets the Stripe primary to the product accent, its buttons to the CTA tokens and the background to the surface token", () => {
    const tokens: Record<string, string> = {
      "--color-product-accent": "#115e59",
      "--color-surface": "#101212",
      "--color-cta-bg": "#0d9488",
      "--color-cta-on": "#fefefe",
    };
    readCssColor.mockImplementation((name: string, fallback: string) => tokens[name] ?? fallback);
    render(<PayoutAccountCard account={ACCOUNT} />);
    fireEvent.click(screen.getByRole("button", { name: "Set up payouts" }));
    expect(appearanceOf()).toMatchObject({
      colorPrimary: "#115e59",
      colorBackground: "#101212",
      buttonPrimaryColorBackground: "#0d9488",
      buttonPrimaryColorBorder: "#0d9488",
      buttonPrimaryColorText: "#fefefe",
    });
    expect(readCssColor).toHaveBeenCalledWith("--color-product-accent", "#0f766e");
    expect(readCssColor).toHaveBeenCalledWith("--color-cta-bg", "#0f766e");
    expect(readCssColor).toHaveBeenCalledWith("--color-cta-on", "#ffffff");
    expect(readCssColor).toHaveBeenCalledWith("--color-surface", "#ffffff");
  });
});
