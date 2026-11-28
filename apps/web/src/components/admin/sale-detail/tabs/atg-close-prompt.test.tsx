import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AtgClosePrompt } from "./atg-close-prompt";

const saleEndsAt = "2026-12-13T19:00:00Z";
const during = new Date("2026-12-13T19:10:00Z");
const afterGrace = new Date("2026-12-13T19:45:00Z");

const lot = (remoteStatus: string | null, lotNumber: number | null = null) =>
  ({
    remoteStatus,
    sold: remoteStatus === "4",
    atgLotId: "a",
    lotNumber,
    title: `Title ${remoteStatus}`,
  }) as never;
const view = (lots: unknown[], endTimeUtc: string | null = null) => ({
  remoteStatus: "published" as const,
  saleEndsAt,
  lots: lots as never[],
  results: [{ endTimeUtc } as never],
});

describe("AtgClosePrompt", () => {
  it("asks staff to close once nothing is open, and names the last lot's time", () => {
    const onClose = vi.fn();
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("2")], "2026-12-13T19:42:00Z")}
        busy={false}
        onClose={onClose}
        now={during}
      />,
    );
    expect(screen.getByText("Bidding has ended on ATG. Close the auction.")).toBeInTheDocument();
    expect(screen.getByText(/The last lot closed at/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("only informs while lots are open: how many have ended, and no button", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("1"), lot("1")])}
        busy={false}
        onClose={vi.fn()}
        now={during}
      />,
    );
    expect(screen.getByText("Lots are closing on ATG: 1 of 3 ended")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("names lots with an unknown status and offers Close", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("9", 12), lot("7", 14)])}
        busy={false}
        onClose={vi.fn()}
        now={during}
      />,
    );
    expect(
      screen.getByText(/Lots 12 and 14 show a status LAX doesn't recognise\./),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Check in Toolbox that they have ended, then close\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("names lots still open long after the sale end and offers Close", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("1", 5)])}
        busy={false}
        onClose={vi.fn()}
        now={afterGrace}
      />,
    );
    expect(
      screen.getByText(/Lot 5 is still open more than 30 minutes after the sale end\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("disables the button while a job runs, and leaves it out for staff who cannot close", () => {
    const { rerender } = render(
      <AtgClosePrompt view={view([lot("4")])} busy onClose={vi.fn()} now={during} />,
    );
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeDisabled();
    rerender(<AtgClosePrompt view={view([lot("4")])} busy={false} now={during} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows nothing before a lot has ended or once the auction is closed", () => {
    const { container, rerender } = render(
      <AtgClosePrompt view={view([lot("1"), lot("0")])} busy={false} now={during} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <AtgClosePrompt
        view={{ ...view([lot("4")]), remoteStatus: "closed" }}
        busy={false}
        now={during}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
