import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WatchingView } from "./watching-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/watching",
  useSearchParams: () => new URLSearchParams(),
}));

const lot = (id: string, title: string, ended: boolean) =>
  ({
    lotId: id,
    title,
    href: `/lot/${id}`,
    lotLabel: "Lot 1",
    saleTitle: "Sale",
    moment: ended ? "closed 2 Nov" : "closes Today 18:00",
    reminder: null,
    ended,
    closesAt: Number(id),
    watchedAt: Number(id),
    image: null,
    displayStyle: "document",
    figure: { label: "current bid", value: "£100" },
    standing: { label: ended ? "Closed" : "Not bidding", tone: "neutral", shape: "ring" },
  }) as never;

function show(lots: never[]) {
  return render(
    <WatchingView
      lots={lots}
      artists={[]}
      searches={[]}
      reach={null}
      emailAccess="ok"
      organisation={null}
    />,
  );
}

describe("Watching lots: ended lots", () => {
  it("lists ended lots in their own Ended group after the open lots", () => {
    show([lot("1", "Gone Lot", true), lot("2", "Open Lot", false)]);
    const open = screen.getByRole("list", { name: "Watched lots" });
    const ended = screen.getByRole("list", { name: "Ended lots" });
    expect(within(open).getByText("Open Lot")).toBeInTheDocument();
    expect(within(open).queryByText("Gone Lot")).toBeNull();
    expect(within(ended).getByText("Gone Lot")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ended" })).toBeInTheDocument();
    expect(open.compareDocumentPosition(ended) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no Ended group when nothing has ended", () => {
    show([lot("2", "Open Lot", false)]);
    expect(screen.queryByRole("heading", { name: "Ended" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Ended lots" })).toBeNull();
  });

  it("shows only the Ended group when every lot has ended", () => {
    show([lot("1", "Gone Lot", true)]);
    expect(screen.queryByRole("list", { name: "Watched lots" })).toBeNull();
    expect(screen.getByRole("list", { name: "Ended lots" })).toBeInTheDocument();
  });

  it("draws Clear ended as the kit's outlined button, not a text button", () => {
    show([lot("1", "Gone Lot", true)]);
    const button = screen.getByRole("button", { name: "Clear ended" });
    expect(button.className).toContain("border-lax-control-edge");
    expect(button.className).not.toContain("hover:bg-lax-hover");
  });
});
