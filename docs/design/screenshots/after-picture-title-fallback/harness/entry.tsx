import { InfoPage } from "@/components/marketing/info/info-page";
import { InfoPageTitle } from "@/components/marketing/info/info-page-title";
import { InfoSection } from "@/components/marketing/info/info-section";
import { MARKETING_PAGE_SHELL } from "@auction/branding";
import * as marketingUi from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { renderToStaticMarkup } from "react-dom/server";

const { AFTER_PICTURE_TITLE, MarketingPageTitle } = marketingUi;
// `afterTitleSpace` does not exist on main, so it is read off the namespace.
const afterTitleSpace = (marketingUi as unknown as { afterTitleSpace?: (s: string) => string })
  .afterTitleSpace as (s: string) => string;

// A picture that renders (a data URI); the runner then turns it into the failed state.
const PICTURE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%23785'/></svg>";

// Bid's information page, through the real InfoPage and InfoPageTitle (cover picture look).
function BidInfo() {
  return (
    <InfoPage
      title={
        <InfoPageTitle
          title="About"
          trail={[{ label: "Home", href: "/" }, { label: "About" }]}
          subtitle="Who we are and how we run our sales."
          cover={{ look: "photo", src: PICTURE, alt: "", credit: null }}
        />
      }
    >
      <InfoSection title="Our story">Content that starts under the title band.</InfoSection>
    </InfoPage>
  );
}

// lax.art artworks landing: the real photo title, then the page's content wrapper with the same
// class composition as art-artworks-catalogue-page.tsx (main: the constant; after: the helper).
function ArtLanding({ after }: { after: boolean }) {
  return (
    <>
      <MarketingPageTitle
        variant="photo"
        title="Paintings"
        subtitle="Works on canvas and panel."
        image={{ src: PICTURE, alt: "" }}
        priority
      />
      <div
        className={cn(
          MARKETING_PAGE_SHELL,
          "flex flex-col gap-8",
          `${after ? afterTitleSpace("picture") : AFTER_PICTURE_TITLE} pb-6 lg:pb-10`,
        )}
      >
        <div className="rounded border border-dashed p-6">Object type tiles and catalogue</div>
      </div>
    </>
  );
}

export function renderPage(kind: "info" | "art", after: boolean): string {
  return renderToStaticMarkup(kind === "info" ? <BidInfo /> : <ArtLanding after={after} />);
}
