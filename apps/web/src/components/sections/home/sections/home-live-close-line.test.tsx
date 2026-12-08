import { saleCloseView } from "@/lib/time/sale-close";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StaticCloseLine } from "./home-live-close-line";

const NOW = new Date("2026-12-07T12:00:00Z");

const view = (endsInMs: number) => {
  const close = saleCloseView(
    {
      endTime: new Date(NOW.getTime() + endsInMs),
      timeZone: "Europe/London",
      deliveryMode: "online",
    },
    NOW,
  );
  if (!close) throw new Error("expected a close line");
  return close;
};

afterEach(cleanup);

describe("StaticCloseLine, the line drawn before the clock code arrives", () => {
  it("keeps the server's urgent tone in the final hour, at a time with seconds", () => {
    const { container } = render(<StaticCloseLine close={view(42 * 60_000 + 8_000)} />);
    expect(screen.getByText("Closes in 42 minutes 8 seconds")).toBeInTheDocument();
    expect(container.firstElementChild).toHaveAttribute("data-urgent", "true");
  });

  it("is calm outside the final hour", () => {
    const { container } = render(<StaticCloseLine close={view(2 * 24 * 60 * 60_000)} />);
    expect(container.firstElementChild).not.toHaveAttribute("data-urgent");
  });
});
