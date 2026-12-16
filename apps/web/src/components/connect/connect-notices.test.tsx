// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConnectErrorBoundary } from "./connect-error-boundary";
import { ConnectInlineAlert } from "./connect-inline-alert";
import { ConnectPreparingPanel } from "./connect-preparing-panel";

describe("ConnectInlineAlert", () => {
  it("announces a failure as an alert with the message as its title", () => {
    render(<ConnectInlineAlert kind="generic" detail="Bank said no" />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Bank said no");
    expect(alert).toHaveAttribute("data-tone", "danger");
  });

  it("shows a calm status for a timed-out check", () => {
    render(<ConnectInlineAlert kind="polling_timed_out" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("data-tone", "info");
    expect(status).toHaveTextContent(
      "Verification is still processing. Refresh status or check back in a few minutes.",
    );
  });

  it("puts a given title above the message", () => {
    render(
      <ConnectInlineAlert
        kind="role_blocked"
        detail="finance_awaiting_owner"
        title="Not started"
      />,
    );
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/Not started\s*\S/);
  });
});

describe("ConnectPreparingPanel", () => {
  it("shows the busy message and the retry button while it is disabled", () => {
    const onRetry = vi.fn();
    render(
      <ConnectPreparingPanel
        preparingAccount
        ensureError="Stripe is down"
        pending
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Setting up your secure payout account…")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Stripe is down");
    expect(screen.getByRole("button", { name: "Try again" })).toBeDisabled();
  });

  it("retries from the error state", () => {
    const onRetry = vi.fn();
    render(
      <ConnectPreparingPanel
        preparingAccount={false}
        ensureError="Stripe is down"
        pending={false}
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Loading payout setup…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("ConnectErrorBoundary", () => {
  it("shows the load failure as an alert with the same copy and a reload button", () => {
    const Boom = () => {
      throw new Error("boom");
    };
    const onReload = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ConnectErrorBoundary onReload={onReload}>
        <Boom />
      </ConnectErrorBoundary>,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Payout setup could not load.");
    expect(alert).toHaveTextContent(
      "Refresh the page or use Refresh status. If this persists, contact support@lax.bid.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Reload payout setup" }));
    expect(onReload).toHaveBeenCalledOnce();
  });
});

describe("ConnectInlineAlert heading", () => {
  it("keeps a given title as an h2", () => {
    render(
      <ConnectInlineAlert
        kind="role_blocked"
        detail="finance_awaiting_owner"
        title="Not started"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Not started" })).toBeInTheDocument();
  });
});
