import { StaffTooltipProvider } from "@auction/staff-ui";
import { render as baseRender, fireEvent, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { AtgClosePrompt } from "./atg-close-prompt";

const render = (ui: ReactElement) => baseRender(<StaffTooltipProvider>{ui}</StaffTooltipProvider>);

const lot = (remoteStatus: string) =>
  ({ remoteStatus, sold: remoteStatus === "4", atgLotId: "a" }) as never;
const ended = (endTimeUtc: string | null) => ({
  remoteStatus: "published" as const,
  lots: [lot("4"), lot("2")],
  results: [{ endTimeUtc } as never],
});

describe("AtgClosePrompt", () => {
  it("asks staff to close and names the last lot's time", () => {
    const onClose = vi.fn();
    render(<AtgClosePrompt view={ended("2026-12-13T19:42:00Z")} busy={false} onClose={onClose} />);
    expect(screen.getByText("Bidding has ended on ATG. Close the auction.")).toBeInTheDocument();
    expect(screen.getByText(/The last lot closed at/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves the time out when ATG gave none, and the button out for staff who cannot close", () => {
    render(<AtgClosePrompt view={ended(null)} busy={false} />);
    expect(screen.queryByText(/The last lot closed at/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("says how many lots are still open, and still lets staff close", () => {
    const onClose = vi.fn();
    const partial = { ...ended(null), lots: [lot("4"), lot("1"), lot("9")] };
    render(<AtgClosePrompt view={partial} busy={false} onClose={onClose} />);
    expect(screen.getByText("Lots are closing on ATG.")).toBeInTheDocument();
    expect(screen.getByText(/2 lots are still open on ATG\./)).toBeInTheDocument();
    expect(screen.queryByText(/The last lot closed at/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says '1 lot' for one lot", () => {
    render(<AtgClosePrompt view={{ ...ended(null), lots: [lot("4"), lot("1")] }} busy={false} />);
    expect(screen.getByText(/1 lot is still open on ATG\./)).toBeInTheDocument();
  });

  it("shows nothing before any lot ended, or once the auction is closed", () => {
    const none = { ...ended(null), lots: [lot("1"), lot("0")] };
    const { container, rerender } = render(<AtgClosePrompt view={none} busy={false} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <StaffTooltipProvider>
        <AtgClosePrompt view={{ ...ended(null), remoteStatus: "closed" }} busy={false} />
      </StaffTooltipProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
