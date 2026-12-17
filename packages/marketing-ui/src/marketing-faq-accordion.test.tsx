import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarketingFaqAccordion } from "./marketing-faq-accordion.js";

const ITEMS = [
  {
    id: "viewing",
    question: "Can I see the work in person?",
    answer: "Yes, by appointment.",
    link: { label: "Plan a visit", href: "/visit" },
  },
  { id: "contact", question: "How do I contact the team?", answer: "Call or email us." },
];

describe("MarketingFaqAccordion", () => {
  it("labels the section and keeps each answer in the page, closed, inside native details", () => {
    const { container } = render(<MarketingFaqAccordion items={ITEMS} />);
    expect(screen.getByRole("heading", { name: "FAQs", level: 2 })).toBeInTheDocument();
    // The questions are summaries, not headings: the section heading is the outline.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    const details = container.querySelectorAll("details");
    expect(details).toHaveLength(2);
    for (const d of details) expect(d).not.toHaveAttribute("open");
    expect(screen.getByText("Yes, by appointment.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan a visit", hidden: true })).toHaveAttribute(
      "href",
      "/visit",
    );
  });

  it("renders nothing without questions", () => {
    const { container } = render(<MarketingFaqAccordion items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
