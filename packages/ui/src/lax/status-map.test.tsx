import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MappedStatusBadge, StatusBadge, defineStatusMap, humanizeStatus } from "./index.js";

const present = defineStatusMap({
  paid: { label: "Paid", tone: "success" },
  live: { label: "Live", tone: "live", live: true },
});

describe("defineStatusMap", () => {
  it("maps known statuses to their label and tone", () => {
    expect(present("paid")).toEqual({ label: "Paid", tone: "success" });
  });

  it("renders an unknown status by name in the neutral tone instead of failing", () => {
    expect(present("partially_refunded")).toEqual({ label: "Partially refunded", tone: "neutral" });
  });
});

describe("humanizeStatus", () => {
  it("reads machine names as sentence case", () => {
    expect(humanizeStatus("ready_for-collection")).toBe("Ready for collection");
  });
});

describe("StatusBadge", () => {
  it("draws live as the neutral badge with the pulsing live dot, never a red block or the danger tint", () => {
    const { container } = render(
      <StatusBadge tone="live" live>
        Live
      </StatusBadge>,
    );
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.className).toContain("--lax-neutral-bg");
    expect(badge.className).not.toContain("--lax-danger-bg");
    expect(badge.className).not.toContain("--lax-live-bg");
    const dot = badge.querySelector("[data-shape=dot] > span") as HTMLElement;
    expect(dot.className).toContain("lax-live-dot-pulse");
    expect(dot.className).toContain("--lax-live-dot");
  });

  it("looks the same whether live comes from the tone or the flag", () => {
    const tone = render(<StatusBadge tone="live">Live</StatusBadge>).container.innerHTML;
    const flag = render(
      <StatusBadge tone="neutral" live>
        Live
      </StatusBadge>,
    ).container.innerHTML;
    expect(tone.replace('data-tone="live"', "")).toBe(flag.replace('data-tone="neutral"', ""));
  });

  it("gives accepted work its own violet apart from the blue of work in review", () => {
    const { container } = render(<StatusBadge tone="accepted">Accepted</StatusBadge>);
    const badge = container.firstElementChild as HTMLElement;
    expect(badge.className).toContain("--lax-accepted-bg");
    expect(badge.className).not.toContain("--lax-info-bg");
  });

  it("pulses the live red dot on a tinted tone", () => {
    const { container } = render(
      <StatusBadge tone="info" live>
        Opening
      </StatusBadge>,
    );
    const dot = container.querySelector("[data-shape=dot] > span") as HTMLElement;
    expect(dot.className).toContain("--lax-live-dot");
  });
});

describe("MappedStatusBadge", () => {
  it("names the state in text, never by colour alone", () => {
    render(<MappedStatusBadge status="paid" present={present} />);
    expect(screen.getByText("Paid")).toBeInTheDocument();
  });
});

describe("StatusBadge on an image", () => {
  it("takes an opaque surface and a glyph in place of the status cue", () => {
    render(
      <StatusBadge tone="neutral" onImage icon={<svg data-testid="glyph" />}>
        Your listing
      </StatusBadge>,
    );
    const badge = screen.getByText("Your listing").parentElement as HTMLElement;
    expect(badge.className).toContain("--lax-surface");
    expect(screen.getByTestId("glyph")).toBeInTheDocument();
    expect(badge.querySelector("[data-shape='ring']")).toBeNull();
  });

  it("keeps a success label green on the opaque surface, so it reads over a picture", () => {
    render(
      <StatusBadge tone="success" onImage>
        Verified
      </StatusBadge>,
    );
    const badge = screen.getByText("Verified").parentElement as HTMLElement;
    expect(badge.className).toContain("bg-[var(--lax-surface");
    expect(badge.className).toContain("text-[var(--lax-success-fg");
    expect(badge.className).not.toContain("text-[var(--lax-fg");
  });

  it("leaves a success badge off a picture on its tint", () => {
    render(<StatusBadge tone="success">Verified</StatusBadge>);
    const badge = screen.getByText("Verified").parentElement as HTMLElement;
    expect(badge.className).toContain("bg-[var(--lax-success-bg");
  });
});
