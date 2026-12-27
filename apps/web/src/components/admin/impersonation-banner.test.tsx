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
  it("is a danger notice in the page flow, with the same words", () => {
    const { container } = open();

    const bar = screen.getByRole("note");
    expect(bar).toHaveAttribute("data-tone", "danger");
    expect(bar).toHaveTextContent(/Impersonating Harbour Ltd\s*· Session ends in 15:00/);
    expect(container.querySelector(".fixed")).toBeNull();
  });

  it("counts the session down", () => {
    open();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("note")).toHaveTextContent("Session ends in 14:55");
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

  it("sets no page padding of its own: the shell's banner slot places it", () => {
    open();
    expect(document.documentElement.style.getPropertyValue("--impersonation-banner-height")).toBe(
      "",
    );
  });

  it("is full width and square, so it reads as a bar across the top of the shell", () => {
    open();
    expect(screen.getByRole("note")).toHaveClass("rounded-none", "border-x-0", "border-t-0");
  });

  it("names the person being viewed as breaking text, so a long name wraps inside the bar", () => {
    render(
      <ImpersonationBanner
        entityName="Harbour Fine Art Holdings Ltd"
        expiresAtIso="2026-12-01T10:15:00Z"
      />,
    );
    expect(screen.getByText("Harbour Fine Art Holdings Ltd")).toHaveClass("break-words");
  });
});
