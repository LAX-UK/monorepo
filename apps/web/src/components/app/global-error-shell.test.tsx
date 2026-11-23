import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalErrorShell } from "./global-error-shell";

describe("GlobalErrorShell", () => {
  beforeEach(() => {
    // The shell draws its own <html> and <body>, which React warns about inside a test container.
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("keeps the main landmark, with the announcement in a live region inside it", () => {
    render(<GlobalErrorShell error={new Error("boom")} reset={() => {}} />);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).not.toHaveAttribute("role");

    const alert = within(main).getByRole("alert");
    expect(
      within(alert).getByRole("heading", { name: "Something went wrong" }),
    ).toBeInTheDocument();
  });

  it("keeps the actions out of the announcement", () => {
    const reset = vi.fn();
    render(<GlobalErrorShell error={new Error("boom")} reset={reset} />);

    const alert = screen.getByRole("alert");
    expect(within(alert).queryByRole("button")).toBeNull();
    screen.getByRole("button", { name: "Try again" }).click();
    expect(reset).toHaveBeenCalledOnce();
  });
});
