// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/merchandise/p-1" }));

const { ActionFailureNotice } = await import("./action-failure-notice.client");

describe("ActionFailureNotice", () => {
  beforeEach(() => sessionStorage.clear());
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

  it("asks to confirm it's you with the kit notice, and signs in afresh back to this page (STF-4)", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    render(
      <ActionFailureNotice
        failure={{ text: "Sign in again", stepUp: true, action: "save the product" }}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Confirm it’s you to save the product");
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith("/api/auth/login?reauth=1&returnTo=%2Fmerchandise%2Fp-1");
    vi.unstubAllGlobals();
  });

  it("says the sign-in could not be confirmed instead of sending them round again", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, search: "", assign });
    const failure = { text: "Sign in again", stepUp: true, action: "save the product" };
    const { rerender } = render(<ActionFailureNotice failure={failure} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in again" }));

    // Back on the page after signing in again, the save still asks for a fresh sign-in.
    rerender(<ActionFailureNotice failure={{ ...failure }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("We could not confirm your sign-in");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Sign out, sign back in, then try the action again.",
    );
    expect(screen.queryByRole("button", { name: "Sign in again" })).toBeNull();
    vi.unstubAllGlobals();
  });
});
