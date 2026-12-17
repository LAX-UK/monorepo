import { act, render, screen } from "@testing-library/react";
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
  return screen.getAllByText(label)[0]?.closest("[data-tone]") as HTMLElement;
}

/** Moves keyboard focus to the first tab stop, as Tab would. */
function tabIn() {
  const stop = document.querySelector<HTMLElement>("[tabindex='0']");
  act(() => stop?.focus());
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

  describe("truncate", () => {
    const LONG = "Awaiting payment confirmation";

    it("is off by default: wraps its cell, no title, not focusable, no tooltip", () => {
      render(<StatusBadge>{LONG}</StatusBadge>);
      expect(badge(LONG)).toHaveClass("shrink-0", "w-fit");
      expect(badge(LONG)).not.toHaveAttribute("title");
      expect(badge(LONG)).not.toHaveAttribute("tabindex");
      expect(screen.getByText(LONG)).not.toHaveClass("truncate");
    });

    it("keeps one line with an ellipsis within the parent, the full text, and no native title", () => {
      render(<StatusBadge truncate>{LONG}</StatusBadge>);
      const el = badge(LONG);
      expect(el).toHaveClass("max-w-full", "min-w-0", "shrink");
      expect(el).not.toHaveClass("shrink-0");
      expect(screen.getByText(LONG)).toHaveClass("truncate", "min-w-0");
      expect(el).toHaveTextContent(LONG);
      expect(el).not.toHaveAttribute("title");
      expect(el).toHaveAttribute("tabindex", "0");
    });

    it("shows the full text in the tooltip on keyboard focus, hidden from assistive tech", async () => {
      render(<StatusBadge truncate>{LONG}</StatusBadge>);
      expect(screen.queryByRole("tooltip")).toBeNull();
      tabIn();
      expect(badge(LONG)).toHaveFocus();
      const tip = await screen.findAllByText(LONG);
      const content = tip.map((n) => n.closest("[data-lax-motion='tip']")).find(Boolean);
      expect(content).toHaveAttribute("aria-hidden", "true");
      // The badge does not point at the tooltip, so the label is read once.
      expect(badge(LONG)).not.toHaveAttribute("aria-describedby");
    });

    it("joins a string and number array for the tooltip", async () => {
      render(<StatusBadge truncate>{["Lots: ", 12, " items"]}</StatusBadge>);
      tabIn();
      expect((await screen.findAllByText("Lots: 12 items")).length).toBeGreaterThan(1);
    });

    it("uses `label` for the tooltip when given, e.g. for node children", async () => {
      render(
        <StatusBadge truncate label="Shipped on 3 March">
          <b>Shipped</b>
        </StatusBadge>,
      );
      tabIn();
      expect(
        await screen.findByText("Shipped on 3 March", { selector: "[data-lax-motion]" }),
      ).toBeTruthy();
    });

    it("adds no tooltip or tab stop for node children without a label", async () => {
      render(
        <StatusBadge truncate>
          <b>Shipped</b>
        </StatusBadge>,
      );
      expect(badge("Shipped")).not.toHaveAttribute("tabindex");
      tabIn();
      expect(screen.queryByRole("tooltip")).toBeNull();
    });
  });
});

describe("LiveBadge", () => {
  it("is the neutral badge with the live dot, labelled Live by default", () => {
    render(<LiveBadge />);
    expect(badge("Live")).toHaveAttribute("data-tone", "neutral");
    expect(badge("Live").querySelector("[data-shape]")).toHaveAttribute("data-shape", "dot");
  });
});
