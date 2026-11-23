import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressBar } from "./index.js";

const fill = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-progress-fill]") as HTMLElement;

describe("ProgressBar", () => {
  it("slides its fill with transform, never width", () => {
    const { container } = render(<ProgressBar percent={25} label="Lots complete" />);
    expect(fill(container).style.transform).toBe(
      "translateX(calc(max(25%, var(--lax-progress-min, 0px)) - 100%))",
    );
    expect(fill(container).style.width).toBe("");
    expect(fill(container).className).toContain("transition-transform");
    expect(fill(container).className).not.toMatch(/transition-\[width\]|duration-\d/);
  });

  it("times the slide with the LAX tokens and holds still under reduced motion", () => {
    const { container } = render(<ProgressBar percent={60} />);
    expect(fill(container).className).toContain("duration-[var(--lax-motion-enter)]");
    expect(fill(container).className).toContain("ease-[var(--lax-ease-out)]");
    expect(fill(container).className).toContain("motion-reduce:transition-none");
  });

  it("clamps the fill and keeps fractions, as a width would", () => {
    const { container, rerender } = render(<ProgressBar percent={-10} />);
    expect(fill(container).style.transform).toBe("translateX(-100%)");
    rerender(<ProgressBar percent={140} />);
    expect(fill(container).style.transform).toBe("translateX(0%)");
    rerender(<ProgressBar percent={62.5} />);
    expect(fill(container).style.transform).toBe(
      "translateX(calc(max(62.5%, var(--lax-progress-min, 0px)) - 100%))",
    );
  });

  it("keeps a started bar at least as long as it is tall, and an empty one empty", () => {
    const { container, rerender } = render(<ProgressBar percent={2} />);
    const track = container.firstElementChild as HTMLElement;
    // The track is the size container that 100cqh measures, and isolates the moving fill.
    expect(track.className).toContain("[container-type:size]");
    expect(track.className).toContain("isolate");
    expect(fill(container).className).toContain(
      "supports-[width:1cqh]:[--lax-progress-min:100cqh]",
    );
    expect(fill(container).style.transform).toBe(
      "translateX(calc(max(2%, var(--lax-progress-min, 0px)) - 100%))",
    );
    rerender(<ProgressBar percent={0} />);
    expect(fill(container).style.transform).toBe("translateX(-100%)");
  });

  it("is a named progressbar with the value it counts", () => {
    render(
      <ProgressBar
        percent={30}
        label="Lots complete"
        valueNow={12}
        valueMax={40}
        valueText="12 of 40"
      />,
    );
    const bar = screen.getByRole("progressbar", { name: "Lots complete" });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "40");
    expect(bar).toHaveAttribute("aria-valuenow", "12");
    expect(bar).toHaveAttribute("aria-valuetext", "12 of 40");
  });

  it("counts in percent when no other value is given", () => {
    render(<ProgressBar percent={41.6} label="Uploading photo.jpg" />);
    const bar = screen.getByRole("progressbar", { name: "Uploading photo.jpg" });
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar).toHaveAttribute("aria-valuenow", "42");
  });

  it("is hidden from assistive tech when it has no name", () => {
    const { container } = render(<ProgressBar percent={50} />);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it("takes the caller's track and fill colours, and names the tone on the fill", () => {
    const { container } = render(
      <ProgressBar
        percent={50}
        className="h-1 bg-staff-sunken"
        fillClassName="bg-staff-fg"
        tone="danger"
      />,
    );
    expect(fill(container)).toHaveAttribute("data-tone", "danger");
    const track = container.firstElementChild as HTMLElement;
    expect(track.className).toContain("h-1");
    expect(track.className).not.toContain("h-1.5");
    expect(track.className).toContain("bg-staff-sunken");
    expect(fill(container).className).toContain("bg-staff-fg");
    expect(fill(container).className).not.toContain("bg-lax-ink");
  });
});
