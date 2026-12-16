import { ArtworkWatchToggle } from "@/components/sections/artwork/artwork-watch-toggle";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const toggleState = vi.hoisted(() => ({ busy: false, watching: true }));
const toggleSpy = vi.hoisted(() => vi.fn());

vi.mock("@/lib/watchlist/use-watchlist-toggle", () => ({
  useWatchlistToggle: () => ({
    watching: toggleState.watching,
    busy: toggleState.busy,
    error: null,
    announce: null,
    toggle: toggleSpy,
    loginHref: "/login?next=%2Flot%2F1",
  }),
}));

describe("ArtworkWatchToggle", () => {
  it("shows the kit busy state and ignores a second press while the request is out", () => {
    toggleState.busy = true;
    toggleSpy.mockClear();
    try {
      render(
        <ArtworkWatchToggle
          lotId="l1"
          initialWatching
          isAuthenticated
          appearance="outlined-block"
          loginNextPath="/lot/1"
        />,
      );
      const button = screen.getByRole("button", { name: "Watching" });
      expect(button).toHaveAttribute("aria-busy", "true");
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(toggleSpy).not.toHaveBeenCalled();
    } finally {
      toggleState.busy = false;
    }
  });

  it("offers a signed-out visitor the sign-in link as a kit button in the default look", () => {
    render(
      <ArtworkWatchToggle
        lotId="l1"
        initialWatching={false}
        isAuthenticated={false}
        loginNextPath="/lot/1"
      />,
    );
    const link = screen.getByRole("link", { name: "Sign in to watch" });
    expect(link).toHaveAttribute("href", "/login?next=%2Flot%2F1");
    expect(link.className).toContain("rounded-md");
  });

  it("gives the default signed-out and not-watching looks the same variant and classes", () => {
    toggleState.watching = false;
    try {
      const { unmount } = render(
        <ArtworkWatchToggle
          lotId="l1"
          initialWatching={false}
          isAuthenticated={false}
          loginNextPath="/lot/1"
        />,
      );
      const signedOut = screen.getByRole("link", { name: "Sign in to watch" }).className;
      unmount();
      render(
        <ArtworkWatchToggle
          lotId="l1"
          initialWatching={false}
          isAuthenticated
          loginNextPath="/lot/1"
        />,
      );
      const notWatching = screen.getByRole("button", { name: "Watch" }).className;
      expect(signedOut).toBe(notWatching);
      expect(signedOut).toContain("bg-surface-container-high");
    } finally {
      toggleState.watching = true;
    }
  });

  it("renders list-action appearance with Stop watching label and lot title aria-label", () => {
    render(
      <ArtworkWatchToggle
        lotId="l1"
        initialWatching
        isAuthenticated
        appearance="list-action"
        lotTitle="Blue Canvas Study"
        loginNextPath="/lot/1"
      />,
    );

    expect(
      screen.getByRole("button", { name: "Stop watching Blue Canvas Study" }),
    ).toHaveTextContent("Stop watching");
  });

  it("gives a signed-out visitor a short label that fits the lot page block, never a cut-off one", () => {
    render(
      <ArtworkWatchToggle
        lotId="l1"
        initialWatching={false}
        isAuthenticated={false}
        appearance="outlined-block"
        loginNextPath="/lot/1"
      />,
    );

    const link = screen.getByRole("link", { name: "Sign in to watch" });
    expect(link).toHaveTextContent("Watch");
    expect(link.querySelector(".truncate")).toBeNull();
  });
});
