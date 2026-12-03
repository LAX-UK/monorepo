import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let session: { user: { id: string } | null; pending: boolean } = { user: null, pending: false };
vi.mock("@/lib/auth/use-app-session", () => ({ useAppSession: () => session }));
vi.mock("@/components/sections/home/sections/home-lot-grid", () => ({
  HomeLotGrid: ({ lots }: { lots: { id: string }[] }) => (
    <ul>
      {lots.map((l) => (
        <li key={l.id}>lot {l.id}</li>
      ))}
    </ul>
  ),
}));

import { HomeForYou } from "./home-for-you";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ok = (data: unknown) => ({ ok: true, json: async () => ({ data }) });

describe("HomeForYou", () => {
  it("signed out: fetches nothing and renders nothing", async () => {
    session = { user: null, pending: false };
    const { container } = render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("signed in with a qualifying interest: heading, subtitle, Change interests, 4 lots", async () => {
    session = { user: { id: "u1" }, pending: false };
    fetchMock.mockResolvedValue(
      ok({ department: "Prints", lots: ["a", "b", "c", "d"].map((id) => ({ id })) }),
    );
    render(<HomeForYou watchedLotIds={[]} canParticipate />);
    expect(await screen.findByRole("heading", { name: "From Prints" })).toBeInTheDocument();
    expect(screen.getByText("Because you chose Prints")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Change interests/ })).toHaveAttribute(
      "href",
      "/settings#interests",
    );
    expect(screen.getAllByText(/^lot /)).toHaveLength(4);
  });

  it("signed in with no interests or too few lots: renders nothing", async () => {
    session = { user: { id: "u2" }, pending: false };
    fetchMock.mockResolvedValue(ok(null));
    const { container } = render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(window.localStorage.getItem("bid:for-you:will-show:u2")).toBe("0"));
    expect(container).toBeEmptyDOMElement();
  });

  it("a failed read shows nothing", async () => {
    session = { user: { id: "u3" }, pending: false };
    fetchMock.mockResolvedValue({ ok: false });
    const { container } = render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("a rate-limited read leaves the buyer's hint alone", async () => {
    session = { user: { id: "u3" }, pending: false };
    window.localStorage.setItem("bid:for-you:will-show:u3", "1");
    fetchMock.mockResolvedValue({ ok: false, status: 429 });
    render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(document.querySelector("[data-home-section=forYou]")).toBeNull());
    expect(window.localStorage.getItem("bid:for-you:will-show:u3")).toBe("1");
  });

  it("keeps room while loading only when this buyer's last answer was a row", async () => {
    session = { user: { id: "u4" }, pending: false };
    window.localStorage.setItem("bid:for-you:will-show:u4", "1");
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await waitFor(() =>
      expect(container.querySelector("[data-home-section=forYou]")).not.toBeNull(),
    );
  });

  it.each([
    ["no hint", null],
    ["a last answer of no row", "0"],
    ["only another buyer's row", "other"],
  ])("keeps no room while loading with %s", async (_name, hint) => {
    session = { user: { id: "u5" }, pending: false };
    if (hint === "other") window.localStorage.setItem("bid:for-you:will-show:u1", "1");
    else if (hint) window.localStorage.setItem("bid:for-you:will-show:u5", hint);
    fetchMock.mockReturnValue(new Promise(() => {}));
    const { container } = render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("does not fetch while the session is still being read", async () => {
    session = { user: null, pending: true };
    render(<HomeForYou watchedLotIds={[]} canParticipate />);
    await Promise.resolve();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
