import { getHomeData } from "@/components/sections/home/get-home-data";
import { HomeCover } from "@/components/sections/home/home-cover";
import { HomeAlsoLiveSection } from "@/components/sections/home/home-hang/home-also-live-section";
import { HomeHangSection } from "@/components/sections/home/home-hang/home-hang-section";
import { HomeSectionsView } from "@/components/sections/home/sections/home-sections-view";
import { HOME_PAGE_FRAME } from "@/components/sections/home/skeletons/home-skeleton";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { NOW, chooseScenario } from "./scenarios";

// The page reads the clock: pin it, so every run draws the same dates.
const RealDate = Date;
class PinnedDate extends RealDate {
  constructor(...args: ConstructorParameters<typeof Date>) {
    if (args.length === 0) super(NOW.getTime());
    else super(...args);
  }
  static override now() {
    return NOW.getTime();
  }
}
globalThis.Date = PinnedDate as DateConstructor;

/**
 * The home page's content as `app/(marketing)/(home)/page.tsx` composes it (cover, then the live
 * or hang section, then the sections), from the real `getHomeData` over the scenario's fixtures.
 * The header, footer and structured data are not drawn.
 */
export async function renderHome(scenario: string): Promise<{ html: string; sections: string[] }> {
  chooseScenario(scenario);
  const { homeState, cover, sections, hang, alsoLive, isAuthenticated, watchedLotIds } =
    await getHomeData();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <div className={HOME_PAGE_FRAME}>
        <HomeCover slides={cover.slides} leadSale={cover.leadSale} signedIn={isAuthenticated} />
        {alsoLive ? (
          <HomeAlsoLiveSection alsoLive={alsoLive} signedIn={isAuthenticated} canParticipate />
        ) : (
          <HomeHangSection hang={hang} />
        )}
        <HomeSectionsView
          homeState={homeState}
          sections={sections}
          watch={{ isAuthenticated, watchedLotIds }}
        />
      </div>
    </QueryClientProvider>,
  );
  return {
    html,
    sections: homeState.sections.filter((id) => (sections as Record<string, unknown>)[id]),
  };
}
