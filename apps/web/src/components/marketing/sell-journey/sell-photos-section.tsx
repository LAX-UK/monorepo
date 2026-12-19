import { LegalUL } from "@/components/marketing/legal-page";
import { SELL_DEPARTMENT_PHOTO_HINTS } from "@/lib/marketing/sell-departments";
import { SELL_PHOTO_TIPS } from "@/lib/marketing/sell-flow-copy";
import { DisclosureGroup, DisclosureItem } from "@auction/ui/lax/disclosure";

/** Photo guidance body — heading lives on parent `LegalH2`. */
export function SellPhotosSection() {
  return (
    <div className="space-y-4">
      <p>
        Strong photos help specialists assess your object faster. Upload at least one image to send;
        three or more is recommended.
      </p>

      <LegalUL>
        {SELL_PHOTO_TIPS.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </LegalUL>

      <DisclosureGroup>
        <DisclosureItem value="watches" title="Watches & clocks">
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["watches-clocks"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </DisclosureItem>
        <DisclosureItem value="motor-cars" title="Motor cars">
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["motor-cars"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </DisclosureItem>
      </DisclosureGroup>
    </div>
  );
}
