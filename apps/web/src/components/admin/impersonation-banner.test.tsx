import { ImpersonationBanner } from "@/components/admin/impersonation-banner";
import { endAdminImpersonationAction } from "@/lib/legal-entity/acting-context.actions";
import { CLIENT_ROUTES } from "@/lib/navigation/client-routes";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/legal-entity/acting-context.actions", () => ({
  endAdminImpersonationAction: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function open() {
  return render(
    <ImpersonationBanner entityName="Harbour Ltd" expiresAtIso="2026-12-01T10:15:00Z" />,
  );
}

describe("ImpersonationBanner", () => {
  it("is a solid danger bar fixed over the page, with the same words", () => {
    const { container } = open();

    const bar = screen.getByRole("status");
    expect(bar).toHaveAttribute("data-tone", "danger");
    expect(bar).toHaveClass("bg-lax-danger-solid");
    expect(container.firstElementChild).toHaveClass("fixed", "inset-x-0", "top-0", "z-[200]");
    expect(bar).toHaveTextContent(/Impersonating Harbour Ltd\s*· Session ends in 15:00/);
  });

  it("counts the session down", () => {
    open();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Session ends in 14:55");
  });

  it("links to the client view", () => {
    open();
    expect(screen.getByRole("link", { name: "View as client" })).toHaveAttribute(
      "href",
      CLIENT_ROUTES.home,
    );
  });

  it("keeps the end form on the same action and ends only after confirming", async () => {
    const { container } = open();
    const form = container.querySelector("form#end-impersonation-form");
    expect(form).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "End now" }));
    expect(screen.getByText("End impersonation?")).toBeInTheDocument();
    expect(
      screen.getByText("You will return to your staff session immediately."),
    ).toBeInTheDocument();
    expect(endAdminImpersonationAction).not.toHaveBeenCalled();

    const confirm = screen.getAllByRole("button", { name: "End now" }).at(-1) as HTMLElement;
    fireEvent.click(confirm);
    await waitFor(() => expect(endAdminImpersonationAction).toHaveBeenCalledTimes(1));
  });

  it("sizes to its content and sets the page's top padding from its measured height", () => {
    const heights: Array<(entries: unknown[]) => void> = [];
    class FakeObserver {
      constructor(callback: (entries: unknown[]) => void) {
        heights.push(callback);
      }
      observe() {}
      disconnect() {}
    }
    const originalObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = FakeObserver as never;
    let offset = 92;
    const spy = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockImplementation(() => offset);

    const { container, unmount } = render(
      <ImpersonationBanner
        entityName="Harbour Fine Art Holdings Ltd"
        expiresAtIso="2026-12-01T10:15:00Z"
      />,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.height).toBe("");
    const read = () =>
      document.documentElement.style.getPropertyValue("--impersonation-banner-height");
    expect(read()).toBe("92px");

    offset = 128;
    act(() => {
      for (const callback of heights) callback([]);
    });
    expect(read()).toBe("128px");

    unmount();
    expect(read()).toBe("");
    spy.mockRestore();
    globalThis.ResizeObserver = originalObserver;
  });

  it("keeps the established look: 16px text from sm up, centred on a 72rem column", () => {
    open();
    const bar = screen.getByRole("status");
    expect(bar).toHaveClass("text-sm", "sm:text-base");
    expect(bar.className).toContain("sm:px-[max(1rem,calc((100%-72rem)/2))]");
  });
});
