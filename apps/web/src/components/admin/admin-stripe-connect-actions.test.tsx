import type { LegalEntity } from "@auction/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminStripeConnectActions } from "./admin-stripe-connect-actions";

const sync = vi.fn();
const link = vi.fn();
const reauth = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/actions/admin-stripe-connect.actions", () => ({
  adminSyncStripeConnectAction: (...a: unknown[]) => sync(...a),
  adminCreateStripeConnectOnboardingLinkAction: (...a: unknown[]) => link(...a),
}));
vi.mock("@/lib/auth/step-up/use-step-up-coordinator", () => ({
  redirectToHostedReauth: (...a: unknown[]) => reauth(...a),
  recentReauthAttempt: () => false,
}));

const entity = {
  id: "le_1",
  kind: "organisation",
  stripeConnectAccountId: "acct_x",
} as LegalEntity;
const STEP_UP = {
  ok: false,
  error: "Recent sign-in required",
  status: 403,
  errorCode: "step_up_required",
};

describe("AdminStripeConnectActions", () => {
  beforeEach(() => {
    for (const fn of [sync, link, reauth]) fn.mockReset();
  });

  it("hides the tools without payout processing access", () => {
    render(<AdminStripeConnectActions entity={entity} canManage={false} />);
    expect(screen.queryByRole("button", { name: "Sync now" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy onboarding link" })).toBeNull();
  });

  it("opens the sign-in-again dialog instead of a raw failure when sync needs step-up", async () => {
    sync.mockResolvedValue(STEP_UP);
    render(<AdminStripeConnectActions entity={entity} canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Confirm it’s you/ })).toBeInTheDocument(),
    );
    expect(screen.queryByText("That did not work")).toBeNull();
  });

  it("does the same for the onboarding link", async () => {
    link.mockResolvedValue(STEP_UP);
    render(<AdminStripeConnectActions entity={entity} canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Copy onboarding link" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /Confirm it’s you/ })).toBeInTheDocument(),
    );
    expect(screen.queryByText("That did not work")).toBeNull();
  });

  it("copies the onboarding link on success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    link.mockResolvedValue({ ok: true, data: { url: "https://connect.example/x" } });
    render(<AdminStripeConnectActions entity={entity} canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Copy onboarding link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://connect.example/x"));
  });

  it("still shows other refusals in place", async () => {
    sync.mockResolvedValue({ ok: false, error: "Stripe is down", status: 502 });
    render(<AdminStripeConnectActions entity={entity} canManage />);
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    await waitFor(() => expect(screen.getByText("Stripe is down")).toBeInTheDocument());
  });
});
