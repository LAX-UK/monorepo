import { InfoPage } from "@/components/marketing/info/info-page";
import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { EnquiryHost } from "@/components/private-sales/enquiry-host";
import {
  PrivateSalesContactLines,
  PrivateSalesPoints,
} from "@/components/private-sales/private-sales-intro";
import type { PageTitleCover } from "@/lib/page-covers/page-title-cover";
import type { EnquiryPath } from "@/lib/private-sales/enquiry-values";
import { MarketingDetailAccordion } from "@auction/marketing-ui/marketing-detail-accordion";

const INTRO =
  "For works you'd rather not offer at public auction, or a work you're looking for that isn't in a sale. A specialist handles it from first conversation to payment, in confidence.";

/**
 * Buy or sell a work privately: the title (over a cover picture where staff chose one), then what
 * a private sale is, on the left, and the enquiry beside it. On a phone the form comes first and
 * the explanation folds under the title.
 */
export function PrivateSalesPage({
  initialPath,
  initialAbout = "",
  cover,
}: {
  initialPath: EnquiryPath;
  /** The work the buying enquiry starts out about, from a link on a lot page. */
  initialAbout?: string;
  cover: PageTitleCover;
}) {
  return (
    <InfoPage
      title={
        <InfoPageTitle
          title="Private sales"
          eyebrow="Buy or sell a work privately"
          subtitle={INTRO}
          cover={cover}
          trail={[
            { label: "Home", href: "/" },
            { label: "Selling", href: "/sell" },
            { label: "Private sales", current: true },
          ]}
        />
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] lg:gap-16">
        <div className="flex flex-col gap-6">
          <MarketingDetailAccordion
            className="lg:hidden"
            items={[
              {
                id: "how",
                title: "How private sales work",
                content: <PrivateSalesPoints />,
              },
            ]}
          />
          <PrivateSalesPoints className="hidden lg:grid" />
          <PrivateSalesContactLines className="hidden lg:flex" />
        </div>
        <div className="flex flex-col gap-6">
          <EnquiryHost initialPath={initialPath} initialAbout={initialAbout} />
          <PrivateSalesContactLines className="lg:hidden" />
        </div>
      </div>
    </InfoPage>
  );
}
