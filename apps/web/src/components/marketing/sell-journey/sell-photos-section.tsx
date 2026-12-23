import { LegalUL } from "@/components/marketing/legal-page";
import {
  DISCLOSURE_ROW,
  DISCLOSURE_ROW_CHEVRON,
  DISCLOSURE_ROW_PANEL,
  DISCLOSURE_ROW_SUMMARY,
} from "@/lib/marketing/disclosure-look";
import { SELL_DEPARTMENT_PHOTO_HINTS } from "@/lib/marketing/sell-departments";
import { SELL_PHOTO_TIPS } from "@/lib/marketing/sell-flow-copy";
import { Disclosure } from "@auction/ui/lax/disclosure";
import { cn } from "@auction/ui/lib/utils";

const HINT_SUMMARY = cn(DISCLOSURE_ROW_SUMMARY, "mt-8 mb-2 group-last/d:mb-0 font-label text-xs");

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
        <Disclosure
          name="sell-photo-hints"
          headingAs="h3"
          title="Watches &amp; clocks"
          className={DISCLOSURE_ROW}
          summaryClassName={HINT_SUMMARY}
          chevronClassName={DISCLOSURE_ROW_CHEVRON}
          panelClassName={DISCLOSURE_ROW_PANEL}
        >
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["watches-clocks"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </Disclosure>
        <Disclosure
          name="sell-photo-hints"
          headingAs="h3"
          title="Motor cars"
          className={DISCLOSURE_ROW}
          summaryClassName={HINT_SUMMARY}
          chevronClassName={DISCLOSURE_ROW_CHEVRON}
          panelClassName={DISCLOSURE_ROW_PANEL}
        >
          <LegalUL>
            {(SELL_DEPARTMENT_PHOTO_HINTS["motor-cars"] ?? []).map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </LegalUL>
        </Disclosure>
      </div>
    </div>
  );
}
