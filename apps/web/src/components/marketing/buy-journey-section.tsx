import { BUY_JOURNEY_STEPS } from "@/components/marketing/buy-journey-content";
import { MarketingProcessSteps } from "@/components/marketing/marketing-process-steps";

/** The three steps of buying, side by side from a tablet up. */
export function BuyJourneySection() {
  return <MarketingProcessSteps steps={BUY_JOURNEY_STEPS} className="md:grid-cols-3" />;
}
