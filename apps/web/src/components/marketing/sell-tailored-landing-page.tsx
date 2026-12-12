import { SellCoverTitle } from "@/components/marketing/sell/sell-cover-title";
import { SellPageTemplate } from "@/components/marketing/sell/sell-page-template";
import { SellPrepare } from "@/components/marketing/sell/sell-prepare";
import { SellProof } from "@/components/marketing/sell/sell-proof";
import { hasDepartmentEvidence } from "@/lib/departments/department-evidence";
import type { DepartmentEvidence } from "@/lib/departments/department-evidence";
import { loadDepartmentEvidence } from "@/lib/departments/load-department-evidence";
import { SELL_FAQ_ITEMS } from "@/lib/marketing/sell-faq-items";
import type { sellContactHref } from "@/lib/marketing/sell-intake";
import { type CoverTitleView, sellCoverView } from "@/lib/sell-pages/sell-cover";
import { metadataForStatic } from "@/lib/seo/metadata-factory";
import { breadcrumbJsonLd, jsonLdScript } from "@/lib/seo/structured-data";
import { departmentDisplayStyle } from "@auction/domain";
import type { Metadata } from "next";

export type SellDepartmentPageProps = {
  path: "/sell/estate" | "/sell/corporate" | "/sell/prints" | "/sell/watches" | "/sell/motor-cars";
  title: string;
  description: string;
  lead: string;
  bullets: readonly string[];
  breadcrumbLabel: string;
  /** Category the form opens with when a visitor chooses "Sell a work". */
  categorySlug?: string;
  /** Kind of enquiry "Talk to a specialist" opens. */
  contactType?: Parameters<typeof sellContactHref>[0];
  /**
   * The department in running text ("watches and clocks"). With a category, the page shows
   * what the house sold and has on sale there, and the next consignment deadline.
   */
  departmentNoun?: string;
};

export function sellTailoredPageMetadata({
  path,
  title,
  description,
}: Pick<SellDepartmentPageProps, "path" | "title" | "description">): Metadata {
  return metadataForStatic({ title, description, path });
}

type ViewProps = SellDepartmentPageProps & {
  /** What the house has done in the department; null when there is nothing to show. */
  evidence: DepartmentEvidence | null;
  cover: CoverTitleView;
};

/** The next consignment deadline as the line under the lead. */
function deadlineLine(evidence: DepartmentEvidence | null, noun: string | undefined): string[] {
  if (!evidence?.deadline || !noun) return [];
  return [`Consign ${noun} by ${evidence.deadline.date} for ${evidence.deadline.saleTitle}`];
}

/**
 * A department page, in the one order of every selling page: the promise on the department's
 * cover, how it works, what to prepare, what it costs, the department's own proof, the people,
 * the questions and the closing action. Only the words and the picture are the department's.
 */
export function SellDepartmentView({
  path,
  description,
  lead,
  title,
  bullets,
  breadcrumbLabel,
  categorySlug,
  contactType,
  departmentNoun,
  evidence,
  cover,
}: ViewProps) {
  return (
    <SellPageTemplate
      cover={cover}
      title={
        <SellCoverTitle
          title={title}
          lead={lead}
          trail={[
            { label: "Home", href: "/" },
            { label: "Sell", href: "/sell" },
            { label: breadcrumbLabel, current: true },
          ]}
          cover={cover}
          source={`${path}_hero`}
          categorySlug={categorySlug}
          contactType={contactType}
          meta={deadlineLine(evidence, departmentNoun)}
        />
      }
      what={<SellPrepare bullets={bullets} description={description} />}
      proof={
        departmentNoun ? (
          <SellProof
            scope="department"
            evidence={evidence}
            department={breadcrumbLabel}
            noun={departmentNoun}
            displayStyle={departmentDisplayStyle(categorySlug)}
          />
        ) : null
      }
      faqItems={SELL_FAQ_ITEMS}
      closingSource={`${path}_submit`}
      categorySlug={categorySlug}
      contactType={contactType}
    />
  );
}

/** The department's cover; a cover that cannot be built is logged and leaves the plain title. */
function departmentCoverOrPlain(
  { categorySlug, path, title }: Pick<SellDepartmentPageProps, "categorySlug" | "path" | "title">,
  all: DepartmentEvidence | null,
): CoverTitleView {
  try {
    return sellCoverView({
      page: { kind: "department", slug: categorySlug ?? path.replace("/sell/", "") },
      title,
      staffPick: null,
      staffPickLot: null,
      departmentImageKey: all?.heroImageKey ?? null,
      soldLots: all?.sold.map(({ lot }) => lot) ?? [],
    });
  } catch (err) {
    console.error("[sell-department-cover] Failed to build the cover:", err);
    return { look: "plain" };
  }
}

/** Loads the department's evidence and cover and shows its page; either is left out if it fails. */
export async function SellTailoredLandingPage(props: SellDepartmentPageProps) {
  const { categorySlug, departmentNoun, path, breadcrumbLabel } = props;
  const loaded = categorySlug && departmentNoun ? await loadDepartmentEvidence(categorySlug) : null;
  const all = loaded?.ok ? loaded.value : null;
  const evidence = all && hasDepartmentEvidence(all) ? all : null;
  const cover = departmentCoverOrPlain(props, all);
  const jsonLdText = jsonLdScript(
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Sell", path: "/sell" },
      { name: breadcrumbLabel, path },
    ]),
  );
  return (
    <>
      <script type="application/ld+json" suppressHydrationWarning>
        {jsonLdText}
      </script>
      <SellDepartmentView {...props} evidence={evidence} cover={cover} />
    </>
  );
}
