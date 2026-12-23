import { LegalUL } from "@/components/marketing/legal-page";
import { NativeAccordionItem } from "@/components/ui/native-accordion";
import { SELL_DEPARTMENT_PHOTO_HINTS } from "@/lib/marketing/sell-departments";
import { SELL_PHOTO_TIPS } from "@/lib/marketing/sell-flow-copy";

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

      {/* The summary carries the margins the prose heading used to (2rem above, 0.5rem below); the last
          one drops its bottom margin because it used to merge with the next heading's. */}
      <div>
        <NativeAccordionItem
          name="sell-photo-hints"
          title="Watches &amp; clocks"
          titleClassName="mt-8 mb-2 group-last/d:mb-0 font-label text-xs"
        >
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["watches-clocks"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </NativeAccordionItem>
        <NativeAccordionItem
          name="sell-photo-hints"
          title="Motor cars"
          titleClassName="mt-8 mb-2 group-last/d:mb-0 font-label text-xs"
        >
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["motor-cars"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </NativeAccordionItem>
      </div>
    </div>
  );
}
