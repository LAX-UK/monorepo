// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CompleteAccountBanner } from "./complete-account-banner.client";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("CompleteAccountBanner", () => {
  it("is a quiet kit notice with a link to finish and a close button", async () => {
    render(<CompleteAccountBanner gapsKey="phone" href="/account/profile" />);
    const notice = await screen.findByRole("note");
    expect(notice.getAttribute("data-tone")).toBe("info");
    expect(screen.getByRole("heading", { name: "You're almost ready" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Complete account" }).getAttribute("href")).toBe(
      "/account/profile",
    );
  });

  it("goes away once closed and stays away for the same gaps", async () => {
    const { unmount } = render(<CompleteAccountBanner gapsKey="phone" href="/account/profile" />);
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    expect(screen.queryByRole("note")).toBeNull();
    unmount();
    render(<CompleteAccountBanner gapsKey="phone" href="/account/profile" />);
    expect(screen.queryByRole("note")).toBeNull();
  });
});
