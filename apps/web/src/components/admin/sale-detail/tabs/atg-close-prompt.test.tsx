import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AtgClosePrompt } from "./atg-close-prompt";

const saleEndsAt = "2026-12-13T19:00:00Z";
const at = (iso: string) => new Date(iso);

const lot = (remoteStatus: string | null, lotNumber: number | null = null) =>
  ({
    remoteStatus,
    sold: remoteStatus === "4",
    atgLotId: "a",
    lotNumber,
    title: `Title ${remoteStatus}`,
  }) as never;
const row = (endTimeUtc: string) => ({ endTimeUtc }) as never;
const view = (lots: unknown[], ends: string[] = []) => ({
  remoteStatus: "published" as const,
  saleEndsAt,
  lots: lots as never[],
  results: ends.map(row),
});

describe("AtgClosePrompt", () => {
  it("ready: asks staff to close once nothing is open, and names the last lot's time", () => {
    const onClose = vi.fn();
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("2")], ["2026-12-13T19:42:00Z"])}
        busy={false}
        onClose={onClose}
        now={at("2026-12-13T19:50:00Z")}
      />,
    );
    expect(screen.getByText("Bidding has ended on ATG. Close the auction.")).toBeInTheDocument();
    expect(screen.getByText(/The last lot closed at/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close on ATG" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closing: only informs while lots are open, with no button", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("1"), lot("1")], ["2026-12-13T19:05:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T19:10:00Z")}
      />,
    );
    expect(screen.getByText("Lots are closing on ATG: 1 of 3 ended")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("a slow normal close keeps informing: lots ended recently, though the sale end was long ago", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("4"), lot("1")], ["2026-12-13T20:05:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T20:20:00Z")}
      />,
    );
    expect(screen.getByText(/Lots are closing on ATG: 2 of 3 ended/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("check: a real stall names the open lots and offers Close", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("1", 5)], ["2026-12-13T19:40:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T20:20:00Z")}
      />,
    );
    expect(screen.getByText("Check the open lots on ATG.")).toBeInTheDocument();
    expect(
      screen.getByText(/Lot 5 is still open and no lot has ended in the last 30 minutes\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("check: lots with a status LAX does not recognise are named", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("9", 12), lot("7", 14)], ["2026-12-13T19:10:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T19:20:00Z")}
      />,
    );
    expect(
      screen.getByText(/Lots 12 and 14 show a status LAX doesn't recognise\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeInTheDocument();
  });

  it("lots not polled yet are never called unrecognised, and many stalled lots are not all listed", () => {
    const unpolled = Array.from({ length: 12 }, (_, i) => lot(null, i + 1));
    render(
      <AtgClosePrompt
        view={view([lot("4"), ...unpolled], ["2026-12-13T19:00:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T20:00:00Z")}
      />,
    );
    expect(screen.queryByText(/doesn't recognise/)).not.toBeInTheDocument();
    expect(screen.getByText(/Lots 1, 2, 3, 4, 5 and 7 more are still open/)).toBeInTheDocument();
  });

  it("says nothing before the sale ends, even when lots are not read yet", () => {
    const { container } = render(
      <AtgClosePrompt
        view={view([lot(null), lot(null)])}
        busy={false}
        now={at("2026-12-13T18:00:00Z")}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("check does not appear before the sale's end time has passed", () => {
    render(
      <AtgClosePrompt
        view={view([lot("4"), lot("9", 3)], ["2026-12-13T17:00:00Z"])}
        busy={false}
        onClose={vi.fn()}
        now={at("2026-12-13T18:30:00Z")}
      />,
    );
    expect(screen.getByText(/Lots are closing on ATG/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("disables the button while a job runs, and leaves it out for staff who cannot close", () => {
    const ready = view([lot("4")], ["2026-12-13T19:10:00Z"]);
    const now = at("2026-12-13T19:20:00Z");
    const { rerender } = render(<AtgClosePrompt view={ready} busy onClose={vi.fn()} now={now} />);
    expect(screen.getByRole("button", { name: "Close on ATG" })).toBeDisabled();
    rerender(<AtgClosePrompt view={ready} busy={false} now={now} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows nothing before a lot has ended or once the auction is closed", () => {
    const now = at("2026-12-13T20:00:00Z");
    const { container, rerender } = render(
      <AtgClosePrompt view={view([lot("1"), lot("0")])} busy={false} now={now} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <AtgClosePrompt
        view={{ ...view([lot("4")]), remoteStatus: "closed" }}
        busy={false}
        now={now}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
