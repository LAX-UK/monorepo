import { HomePagePreviewSection } from "@/components/admin/home-page/home-page-preview";
import { buildHomeComposition } from "@/components/sections/home/build-home-composition";
import { explainHomePage } from "@/lib/admin/home-page/home-page-preview";
import { FormPage, Section, SectionsPageSkeleton, StaffTooltipProvider } from "@auction/staff-ui";
import { renderToStaticMarkup } from "react-dom/server";
import { currentScenario, useScenario } from "./scenarios";

const DESCRIPTION =
  "What the home page shows now, and choices that belong to no sale. Covers, featured lots and pins are set on each sale.";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <StaffTooltipProvider>
      <div
        data-staff-ui=""
        data-staff-product="bid"
        className="min-h-screen bg-staff-canvas text-staff-fg"
      >
        <main className="mx-auto w-full max-w-[1040px] px-4 py-6 sm:px-6">{children}</main>
      </div>
    </StaffTooltipProvider>
  );
}

/** The selling picture setting is unchanged by this work; a plain section stands in for it. */
const SellingStandIn = () => (
  <Section
    title="Selling picture"
    description="Shown beside “Thinking of selling?” only when no recent sale sold a work and no sale is coming up with highlights. Otherwise the band shows those works."
  >
    <div className="h-24 rounded-staff-md bg-staff-sunken" />
  </Section>
);

export async function renderState(name: string): Promise<string> {
  if (name === "loading") {
    return renderToStaticMarkup(
      <Shell>
        <SectionsPageSkeleton
          title="Home page"
          description={DESCRIPTION}
          sections={[
            {
              title: "What the home page shows now",
              description:
                "Built from the same data as the public page. Featured lots and pins are set on each sale's Cover tab.",
              action: true,
              body: "blocks",
              rows: [4, 4, 4],
            },
            { title: "Selling picture", body: "picker", rows: 1 },
          ]}
        />
      </Shell>,
    );
  }
  const scenario = useScenario(name === "error" ? "live" : name);
  const result =
    name === "error"
      ? ({ ok: false, preview: null } as const)
      : ({
          ok: true,
          preview: explainHomePage(await buildHomeComposition(scenario.now), scenario.now),
        } as const);
  return renderToStaticMarkup(
    <Shell>
      <FormPage title="Home page" description={DESCRIPTION}>
        <HomePagePreviewSection result={result} canEdit />
        <SellingStandIn />
      </FormPage>
    </Shell>,
  );
}
export { currentScenario };
