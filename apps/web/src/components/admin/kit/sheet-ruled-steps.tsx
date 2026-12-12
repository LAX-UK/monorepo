import { MarketingRuledSteps } from "@auction/marketing-ui/marketing-ruled-steps";
import { SheetSection } from "./sheet-frame";

const THREE = [
  {
    title: "Tell us what you like",
    body: "Send an enquiry about any work and we reply within a day.",
  },
  {
    title: "See it in person",
    body: "Visit the gallery or ask for a private viewing.",
    link: { label: "Plan a visit", href: "#" },
  },
  { title: "Take it home", body: "We arrange payment, framing and delivery." },
] as const;

const FOUR = [
  ...THREE,
  { title: "Keep in touch", body: "We write when new work from the artist arrives." },
] as const;

/** Ruled steps for the marketing pages: shown in the client density only. */
export function SheetRuledSteps() {
  return (
    <SheetSection
      id="ruled-steps"
      title="Ruled steps"
      description="Steps in columns separated by thin rules: numeral, heading, a line or two, an optional link. Columns from 768px (two on a tablet, three or four on a desktop); stacked with rules between on a phone."
      densities={["client"]}
    >
      {() => (
        <div className="flex flex-col gap-10">
          <MarketingRuledSteps steps={THREE} aria-label="Three steps" />
          <MarketingRuledSteps steps={FOUR} aria-label="Four steps" />
        </div>
      )}
    </SheetSection>
  );
}
