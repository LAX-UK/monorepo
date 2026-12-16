import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveBadge } from "./live-badge.js";
import {
  STATUS_BADGE_DEFAULT_SHAPE,
  STATUS_BADGE_TONE_CLASSES,
  StatusBadge,
  type StatusBadgeShape,
  type StatusBadgeTone,
} from "./status-badge.js";

const TONES = Object.keys(STATUS_BADGE_TONE_CLASSES) as StatusBadgeTone[];
const SHAPES: StatusBadgeShape[] = ["ring", "dot", "check", "alert"];

function badge(label = "Under review") {
  return screen.getByText(label).closest("[data-tone]") as HTMLElement;
}

describe("StatusBadge", () => {
  it("is one size: 20px tall, 12px label at weight 500, on the LAX badge radius", () => {
    render(<StatusBadge>Under review</StatusBadge>);
    expect(badge()).toHaveClass("h-5", "text-xs", "font-medium");
    // 4px wherever the LAX system is loaded (Bid, both staff tools); a pill in other products.
    expect(badge()).toHaveClass("rounded-[var(--lax-radius-badge,9999px)]");
  });

  it("centres its label and any inline countdown on one line", () => {
    render(
      <StatusBadge>
        Live<time className="ml-1">2h 3m</time>
      </StatusBadge>,
    );
    const label = screen.getByText("2h 3m").parentElement as HTMLElement;
    expect(label).toHaveClass("inline-flex", "items-center");
  });

  it("never changes the case or spacing of its label", () => {
    render(<StatusBadge>Under review</StatusBadge>);
    const { className } = badge();
    expect(className).not.toMatch(/uppercase|tracking-/);
    expect(className).not.toMatch(/text-\[1[01]px\]/);
  });

  it("is neutral with a hollow ring when no tone is given", () => {
    render(<StatusBadge>Under review</StatusBadge>);
    expect(badge()).toHaveAttribute("data-tone", "neutral");
    expect(badge().querySelector("[data-shape]")).toHaveAttribute("data-shape", "ring");
  });

  describe.each(TONES)("%s tone", (tone) => {
    it("draws its tint and label colour from the tone table", () => {
      render(<StatusBadge tone={tone}>Under review</StatusBadge>);
      for (const token of STATUS_BADGE_TONE_CLASSES[tone].split(" ")) {
        expect(badge()).toHaveClass(token);
      }
    });

    it("pairs its colour with a cue, so it never relies on hue alone", () => {
      render(<StatusBadge tone={tone}>Under review</StatusBadge>);
      const cue = badge().querySelector("[data-shape]");
      expect(cue).toHaveAttribute("data-shape", STATUS_BADGE_DEFAULT_SHAPE[tone]);
      expect(cue).toHaveAttribute("aria-hidden", "true");
    });

    it.each(SHAPES)("can draw the %s cue instead", (shape) => {
      render(
        <StatusBadge tone={tone} shape={shape}>
          Under review
        </StatusBadge>,
      );
      expect(badge().querySelectorAll("[data-shape]")).toHaveLength(1);
      expect(badge().querySelector("[data-shape]")).toHaveAttribute("data-shape", shape);
    });
  });

  it("maps each kind of state to its cue: not started, in progress, done, blocked", () => {
    expect(STATUS_BADGE_DEFAULT_SHAPE).toEqual({
      neutral: "ring",
      info: "dot",
      accepted: "dot",
      success: "check",
      warning: "alert",
      danger: "alert",
      live: "dot",
    });
  });

  it("pulses its dot with the kit's live-dot pulse, only for something live", () => {
    const { unmount } = render(<StatusBadge tone="live">Live</StatusBadge>);
    expect(badge("Live").querySelector("[data-shape] > span")).toHaveClass("lax-live-dot-pulse");
    unmount();
    render(
      <StatusBadge tone="warning" shape="dot">
        Extended
      </StatusBadge>,
    );
    expect(badge("Extended").querySelector("[data-shape] > span")).not.toHaveClass(
      "lax-live-dot-pulse",
    );
  });

  it("never cuts its label short, since the words are the status", () => {
    render(<StatusBadge>Documents requested by our team</StatusBadge>);
    expect(screen.getByText("Documents requested by our team")).not.toHaveClass("truncate");
    expect(badge("Documents requested by our team").className).not.toMatch(/truncate|max-w-/);
    expect(badge("Documents requested by our team")).toHaveClass("shrink-0", "whitespace-nowrap");
  });

  it("reads as its words alone to assistive technology", () => {
    render(
      <p>
        Status: <StatusBadge tone="success">Approved</StatusBadge>
      </p>,
    );
    expect(screen.getByText(/Status:/).textContent).toBe("Status: Approved");
  });
});

describe("LiveBadge", () => {
  it("is the neutral badge with the live dot, labelled Live by default", () => {
    render(<LiveBadge />);
    expect(badge("Live")).toHaveAttribute("data-tone", "neutral");
    expect(badge("Live").querySelector("[data-shape]")).toHaveAttribute("data-shape", "dot");
  });

  describe("truncate", () => {
    it("is off by default: the label wraps its cell and no title is added", () => {
      render(<StatusBadge>Awaiting payment confirmation</StatusBadge>);
      expect(badge("Awaiting payment confirmation")).toHaveClass("shrink-0", "w-fit");
      expect(badge("Awaiting payment confirmation")).not.toHaveAttribute("title");
      expect(screen.getByText("Awaiting payment confirmation")).not.toHaveClass("truncate");
    });

    it("keeps one line with an ellipsis within the parent, and the full text", () => {
      render(<StatusBadge truncate>Awaiting payment confirmation</StatusBadge>);
      const el = badge("Awaiting payment confirmation");
      expect(el).toHaveClass("max-w-full", "min-w-0", "shrink");
      expect(el).not.toHaveClass("shrink-0");
      expect(screen.getByText("Awaiting payment confirmation")).toHaveClass("truncate", "min-w-0");
      // Visually cut, never removed: assistive tech reads the whole label.
      expect(el).toHaveTextContent("Awaiting payment confirmation");
      expect(el).toHaveAttribute("title", "Awaiting payment confirmation");
    });

    it("keeps a caller's own title and adds none for non-text children", () => {
      const { rerender } = render(
        <StatusBadge truncate title="Order status">
          Shipped
        </StatusBadge>,
      );
      expect(badge("Shipped")).toHaveAttribute("title", "Order status");
      rerender(
        <StatusBadge truncate>
          <b>Shipped</b>
        </StatusBadge>,
      );
      expect(badge("Shipped")).not.toHaveAttribute("title");
    });
  });
});
