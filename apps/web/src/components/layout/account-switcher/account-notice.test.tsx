import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/bids" }));

const clearAccountNotice = vi.fn();
vi.mock("@/lib/navigation/account-notice-cookie.client", () => ({
  clearAccountNotice: () => clearAccountNotice(),
}));

import { renderToString } from "react-dom/server";
import { AccountNotice, AccountNoticeLine } from "./account-notice";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("AccountNotice", () => {
  it("is a polite live region that says what changed, and clears its cookie once the page has settled, not on first paint", () => {
    render(<AccountNotice message="Switched to Northbank Gallery to show this." />);
    const notice = screen.getByTestId("account-notice");
    expect(notice).toHaveAttribute("aria-live", "polite");
    expect(notice).toHaveTextContent("Switched to Northbank Gallery to show this.");
    // A redirect right after first paint must still find the cookie for the page it lands on.
    expect(clearAccountNotice).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(clearAccountNotice).toHaveBeenCalledTimes(1);
  });

  it("puts the live region on the page empty and fills it after mount, so it is announced", () => {
    const firstPaint = renderToString(<AccountNoticeLine message="Switched." />);
    expect(firstPaint).toContain('aria-live="polite"');
    expect(firstPaint).not.toContain("Switched.");

    render(<AccountNoticeLine message="Switched." />);
    expect(screen.getByTestId("account-notice")).toHaveTextContent("Switched.");
  });

  it("can be dismissed", () => {
    render(<AccountNotice message="Switched." />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByTestId("account-notice")).toBeNull();
  });
});
