import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InPageTabLink } from "./in-page-tab-link";

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

function renderLink(onClick?: () => void) {
  render(
    <InPageTabLink href="/admin/clients/user_1?tab=payments" {...(onClick ? { onClick } : {})}>
      Payments
    </InPageTabLink>,
  );
  return screen.getByRole("link", { name: "Payments" });
}

describe("InPageTabLink", () => {
  it("is a real link to the tab's address", () => {
    expect(renderLink()).toHaveAttribute("href", "/admin/clients/user_1?tab=payments");
  });

  it("switches the address in place on a plain click, with no page request", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const onClick = vi.fn();
    const link = renderLink(onClick);

    const notPrevented = fireEvent.click(link, { button: 0 });

    expect(notPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(pushState).toHaveBeenCalledWith(null, "", "/admin/clients/user_1?tab=payments");
    expect(window.location.search).toBe("?tab=payments");
  });

  it.each([
    ["meta", { metaKey: true }],
    ["ctrl", { ctrlKey: true }],
    ["shift", { shiftKey: true }],
    ["alt", { altKey: true }],
    ["middle button", { button: 1 }],
  ])("leaves a %s click to the browser", (_name, init) => {
    const pushState = vi.spyOn(window.history, "pushState");
    const link = renderLink();

    const notPrevented = fireEvent.click(link, { button: 0, ...init });

    expect(notPrevented).toBe(true);
    expect(pushState).not.toHaveBeenCalled();
  });

  it("does nothing when the caller already handled the click", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    const link = renderLink();
    link.addEventListener("click", (event) => event.preventDefault(), { capture: true });

    fireEvent.click(link, { button: 0 });

    expect(pushState).not.toHaveBeenCalled();
  });
});
