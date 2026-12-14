import { MarketingRuledSteps } from "../marketing-ruled-steps.js";
import { MarketingStepCard } from "../marketing-step-card.js";
import { KitSection, KitState } from "./kit-frame.js";

const STEPS = [
  { title: "Choose a print", body: "Pick a size and a frame, or leave it unframed." },
  { title: "Pay securely", body: "Cards and wallets, with the total shown before you confirm." },
  { title: "We pack it", body: "Every print is checked and packed flat by hand." },
] as const;

export function SheetSteps() {
  return (
    <KitSection
      id="client-kit-steps"
      title="Step pattern"
      description="Numbered steps in two forms: ruled columns for a short overview, and bordered cards with prose, links and a help line for a full guide."
    >
      <KitState label="Ruled steps">
        <MarketingRuledSteps steps={STEPS} headingLevel={3} aria-label="How an order works" />
      </KitState>
      <KitState label="Step card">
        <MarketingStepCard
          step={1}
          title="Choose a print"
          links={[
            { label: "How sizes work", href: "#sizes" },
            { label: "Choosing a frame", href: "#frames" },
          ]}
          footer="Need further help? Contact us."
        >
          <p className="m-0">Browse by artist or theme, then pick a size.</p>
        </MarketingStepCard>
      </KitState>
      <KitState label="Step card, prose only">
        <MarketingStepCard step={2} title="Pay securely">
          <p className="m-0">The total, delivery included, is shown before you confirm.</p>
        </MarketingStepCard>
      </KitState>
    </KitSection>
  );
}
