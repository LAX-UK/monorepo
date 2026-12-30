import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useReturnFocus } from "./return-focus.js";

function Harness({ open, fallback }: { open: boolean; fallback?: () => HTMLElement | null }) {
  const onCloseAutoFocus = useReturnFocus(open, fallback);
  return (
    <>
      <button type="button">Elsewhere</button>
      <button type="button" data-testid="close" onClick={(e) => onCloseAutoFocus(e.nativeEvent)}>
        Close
      </button>
    </>
  );
}

describe("useReturnFocus", () => {
  it("returns focus to what held it when the overlay opened", () => {
    const { rerender } = render(<Harness open={false} />);
    const opener = screen.getByRole("button", { name: "Elsewhere" });
    opener.focus();
    rerender(<Harness open />);
    screen.getByTestId("close").focus();
    act(() => screen.getByTestId("close").click());
    expect(document.activeElement).toBe(opener);
  });

  it("uses the fallback when nothing was focused on opening", () => {
    const { rerender } = render(
      <Harness open={false} fallback={() => document.querySelector("button")} />,
    );
    (document.activeElement as HTMLElement | null)?.blur();
    rerender(<Harness open fallback={() => document.querySelector("button")} />);
    screen.getByTestId("close").focus();
    act(() => screen.getByTestId("close").click());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });
});
