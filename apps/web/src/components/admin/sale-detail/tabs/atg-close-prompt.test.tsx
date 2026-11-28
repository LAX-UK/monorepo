import { StaffTooltipProvider } from "@auction/staff-ui";
import { render as baseRender, fireEvent, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { AtgClosePrompt } from "./atg-close-prompt";

const render = (ui: ReactElement) => baseRender(<StaffTooltipProvider>{ui}</StaffTooltipProvider>);

const saleEndTime = new Date("2026-12-13T19:00:00Z");
const soon = new Date("2026-12-13T19:10:00Z");
const overdue = new Date("2026-12-13T19:45:00Z");

const lot = (remoteStatus: string, index: number) =>
  ({
    remoteStatus,
    sold: remoteStatus === "4",
    atgLotId: "a",
    lotNumber: index + 1,
    title: `Work ${index + 1}`,
  }) as never;
const view = (statuses: string[], endTimeUtc: string | null = "2026-12-13T19:42:00Z") => ({
  remoteStatus: "published" as const,
  lots: statuses.map((status, i) => lot(status, i)),
  results: [{ endTimeUtc } as never],
});

describe("AtgClosePrompt", () => {
  it("is information only while lots are still ending: how many have ended, and no button", () => {
    render(
      <AtgClosePrompt
        view={view(["4", "2", "1", "0"])}
        saleEndTime={saleEndTime}
        busy={false}
        now={soon}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText("Lots are closing on ATG: 2 of 4 ended")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks staff to close once every lot has ended, in the destructive style", () => {
    const onClose = vi.fn();
    render(
      <AtgClosePrompt
        view={view(["4", "2"])}
        saleEndTime={saleEndTime}
        busy={false}
        now={soon}
        onClose={onClose}
      />,
    );
    expect(screen.getByText("Bidding has ended on ATG. Close the auction.")).toBeInTheDocument();
    expect(screen.getByText(/The latest lot closed at/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("names lots with a status LAX does not recognise, then offers to close", () => {
    const onClose = vi.fn();
    render(
      <AtgClosePrompt
        view={view(["4", "9", "7"])}
        saleEndTime={saleEndTime}
        busy={false}
        now={soon}
        onClose={onClose}
      />,
    );
    expect(screen.getByText("Check the lots still open on ATG")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Lot 2 and Lot 3 show a status LAX doesn't recognise\. Check in Toolbox that they have ended, then close\./,
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("says 'shows' for a single unrecognised lot", () => {
    render(
      <AtgClosePrompt view={view(["4", "9"])} saleEndTime={saleEndTime} busy={false} now={soon} />,
    );
    expect(screen.getByText(/Lot 2 shows a status LAX doesn't recognise/)).toBeInTheDocument();
  });

  it("names lots still open more than 30 minutes after the sale ended", () => {
    render(
      <AtgClosePrompt
        view={view(["4", "1", "0"])}
        saleEndTime={saleEndTime}
        busy={false}
        now={overdue}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        /Lot 2 and Lot 3 are still open more than 30 minutes after the sale ended\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("leaves the button out for staff who cannot close, and the time out when ATG gave none", () => {
    render(
      <AtgClosePrompt
        view={view(["4", "2"], null)}
        saleEndTime={saleEndTime}
        busy={false}
        now={soon}
      />,
    );
    expect(screen.queryByText(/The latest lot closed at/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows nothing before any lot ended, or once the auction is closed", () => {
    const none = view(["1", "0"]);
    const { container, rerender } = render(
      <AtgClosePrompt view={none} saleEndTime={saleEndTime} busy={false} now={soon} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <StaffTooltipProvider>
        <AtgClosePrompt
          view={{ ...view(["2"]), remoteStatus: "closed" }}
          saleEndTime={saleEndTime}
          busy={false}
          now={soon}
        />
      </StaffTooltipProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
