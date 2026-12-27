import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { WatchingView } from "./watching-view";

const clearAction = vi.fn();
const restoreAction = vi.fn();
const notifyAction = vi.fn();
vi.mock("@/lib/watching/clear-ended.actions", () => ({
  clearEndedWatchedLotsAction: () => clearAction(),
  restoreWatchedLotsAction: (ids: string[]) => restoreAction(ids),
}));
vi.mock("@/lib/ui/notify", () => ({
  notify: {
    action: (...args: unknown[]) => notifyAction(...args),
    error: vi.fn(),
    success: vi.fn(),
  },
}));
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

  it("clears ended lots through the server action and offers Undo that restores them", async () => {
    clearAction.mockResolvedValue({ ok: true, removed: ["1"] });
    restoreAction.mockResolvedValue({ restored: 1 });
    show([lot("1", "Gone Lot", true), lot("2", "Open Lot", false)]);
    await userEvent.click(screen.getByRole("button", { name: "Clear ended" }));
    await waitFor(() => expect(notifyAction).toHaveBeenCalled());
    const [title, opts] = notifyAction.mock.calls[0] as [string, { onAction: () => void }];
    expect(title).toBe("1 ended lot removed");
    opts.onAction();
    await waitFor(() => expect(restoreAction).toHaveBeenCalledWith(["1"]));
  });

  it("has no Clear ended button while nothing has ended", () => {
    show([lot("2", "Open Lot", false)]);
    expect(screen.queryByRole("button", { name: "Clear ended" })).toBeNull();
  });
});
