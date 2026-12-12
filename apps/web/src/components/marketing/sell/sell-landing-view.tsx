import type { FaqItem } from "@/components/marketing/faq/faq-data";
import { SellPrivateSalesNote } from "@/components/marketing/sell/sell-closing-cta";
import { SellCoverTitle } from "@/components/marketing/sell/sell-cover-title";
import { SellDepartmentTiles } from "@/components/marketing/sell/sell-department-tiles";
import { SellPageTemplate } from "@/components/marketing/sell/sell-page-template";
import { SellProof } from "@/components/marketing/sell/sell-proof";
import { SELL_HERO_LEAD, SELL_HERO_TITLE } from "@/lib/marketing/sell-landing";
import type { CoverTitleView } from "@/lib/sell-pages/sell-cover";
import type { SellDepartmentTile } from "@/lib/sell-pages/sell-tiles";
import type { LotMediaTreatmentIndex } from "@auction/domain";
import type { Lot } from "@auction/types";

type Props = {
  cover: CoverTitleView;
  tiles: readonly SellDepartmentTile[];
  recentlySold: readonly Lot[];
  treatments: LotMediaTreatmentIndex;
  faqItems: readonly FaqItem[];
};

/** The selling landing: promise, how it works, what we sell, what it costs, proof, people, questions. */
export function SellLandingView({ cover, tiles, recentlySold, treatments, faqItems }: Props) {
  return (
    <SellPageTemplate
      cover={cover}
      title={
        <SellCoverTitle
          title={SELL_HERO_TITLE}
          lead={SELL_HERO_LEAD}
          trail={[
            { label: "Home", href: "/" },
            { label: "Sell", current: true },
          ]}
          cover={cover}
          source="sell_hero"
        />
      }
      what={<SellDepartmentTiles tiles={tiles} />}
      proof={<SellProof scope="house" sold={recentlySold} treatments={treatments} />}
      faqItems={faqItems}
      closingSource="sell_closing"
      closingFootnote={<SellPrivateSalesNote />}
    />
  );
}
