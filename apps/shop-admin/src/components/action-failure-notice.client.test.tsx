// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/merchandise/p-1" }));

const { ActionFailureNotice } = await import("./action-failure-notice.client");

describe("ActionFailureNotice", () => {
  afterEach(cleanup);

  it("shows nothing without a failure", () => {
    const { container } = render(<ActionFailureNotice failure={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows what went wrong as a danger notice", () => {
    render(<ActionFailureNotice failure={{ text: "Could not save the product." }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not save the product.");
    expect(screen.queryByRole("button", { name: "Sign in again" })).toBeNull();
  });

  it("asks to confirm it's you with the kit notice, and returns to this page (STF-4)", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(
      <ActionFailureNotice
        failure={{ text: "Sign in again", stepUp: true, action: "save the product" }}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Confirm it’s you to save the product");
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith("/api/auth/login?returnTo=%2Fmerchandise%2Fp-1");
    vi.unstubAllGlobals();
  });
});
