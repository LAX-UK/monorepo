/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CheckoutConfirmationPoller,
  FAST_POLL_MAX_ATTEMPTS,
  FAST_POLL_MS,
  SLOW_POLL_MAX_ATTEMPTS,
  SLOW_POLL_MS,
} from "./checkout-confirmation-poller.client";

const refresh = vi.fn();
// A stable router, as in the app: a new object each render would restart the effect.
const router = { refresh };
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

describe("CheckoutConfirmationPoller", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    refresh.mockReset();
    vi.useRealTimers();
  });

  it("announces processing status while active", () => {
    render(<CheckoutConfirmationPoller active />);
    expect(screen.getByText(/payment is processing/i)).toBeTruthy();
  });

  it("renders nothing when inactive", () => {
    const { container } = render(<CheckoutConfirmationPoller active={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("stops after a bounded number of attempts and points to the orders", () => {
    render(<CheckoutConfirmationPoller active />);
    act(() => {
      vi.advanceTimersByTime(FAST_POLL_MS * (FAST_POLL_MAX_ATTEMPTS + 5));
    });
    expect(refresh).toHaveBeenCalledTimes(FAST_POLL_MAX_ATTEMPTS);
    expect(screen.getByText(/still processing/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Order history" })).toBeTruthy();
  });

  it("keeps a slow, capped check after the window has lapsed", () => {
    render(<CheckoutConfirmationPoller active={false} slow />);
    expect(screen.getByText(/if you were charged, your order will appear here/i)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(SLOW_POLL_MS * 2);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    act(() => {
      vi.advanceTimersByTime(SLOW_POLL_MS * SLOW_POLL_MAX_ATTEMPTS);
    });
    expect(refresh).toHaveBeenCalledTimes(SLOW_POLL_MAX_ATTEMPTS);
  });
});
