import { EditorialBlockRenderer } from "@/components/editorial/editorial-block-renderer";
import { ArtExhibitionArtists } from "@/components/exhibition/art-exhibition-artists";
import { ArtExhibitionFacts } from "@/components/exhibition/art-exhibition-facts";
import { ArtExhibitionInstallationViews } from "@/components/exhibition/art-exhibition-installation-views";
import { ArtExhibitionPress } from "@/components/exhibition/art-exhibition-press";
import { ArtExhibitionSpecialist } from "@/components/exhibition/art-exhibition-specialist";
import { ArtExhibitionWorks } from "@/components/exhibition/art-exhibition-works.client";
import { ArtGalleryTeamBand } from "@/components/gallery-team/art-gallery-team-band";
import { ArtMediaPageTitle } from "@/components/layout/art-media-page-title";
import { ArtSection } from "@/components/layout/art-section";
import { artServices } from "@/lib/art-services.server";
import { exhibitionSectionTabs } from "@/lib/editorial/editorial-page-title.vm";
import { composeExhibitionDetailPage } from "@/lib/editorial/editorial-pages.composer";
import { buildArtGalleryTeam } from "@/lib/gallery-team/art-gallery-team.vm";
import { notFoundOrUnavailable } from "@/lib/seo/page-status";
import { artPageTitle } from "@/lib/seo/seo-metadata";
import { MARKETING_PAGE_SHELL } from "@auction/branding";
import { MarketingPageTitle, MarketingSubNav } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import type { Metadata } from "next";
import { cache } from "react";

type ExhibitionPageProps = {
  params: Promise<{ slug: string }>;
};

const loadExhibition = cache((slug: string) => composeExhibitionDetailPage(artServices, slug));

export async function generateMetadata({ params }: ExhibitionPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadExhibition(slug);
  if (result.status !== "ok") notFoundOrUnavailable(result.status, "Exhibition");
  const { exhibition } = result.data;
  return {
    title: artPageTitle(exhibition.title),
    ...(exhibition.summary ? { description: exhibition.summary } : {}),
    alternates: { canonical: `/exhibitions/${encodeURIComponent(exhibition.slug)}` },
    openGraph: {
      title: exhibition.title,
      ...(exhibition.summary ? { description: exhibition.summary } : {}),
      ...(exhibition.coverUrl ? { images: [{ url: exhibition.coverUrl }] } : {}),
    },
  };
}

export default async function ExhibitionDetailPage({ params }: ExhibitionPageProps) {
  const { slug } = await params;
  const result = await loadExhibition(slug);
  if (result.status !== "ok") notFoundOrUnavailable(result.status, "Exhibition");

  const { exhibition, metaLine, ended, dateLabel, facts, body, works, artists, press } =
    result.data;
  const { viewer, favoriteAuth } = result.data;
  const hasOverview = body.blocks.length > 0;
  const hasInstallationViews = exhibition.installationMedia.length > 0;
  const sectionTabs = exhibitionSectionTabs({
    overview: hasOverview,
    works: works.length > 0,
    artists: artists.length > 0,
    press: press.length > 0,
  });
  const title = {
    title: exhibition.title,
    eyebrow: ended ? "Closed" : null,
    subtitle: exhibition.summary,
    meta: [metaLine],
  };

  return (
    <article className="flex flex-col">
      {exhibition.coverUrl ? (
        <ArtMediaPageTitle
          variant="media"
          image={{
            src: exhibition.coverUrl,
            alt: "" /* alt: mood picture behind the exhibition title */,
          }}
          priority
          {...title}
        />
      ) : (
        <MarketingPageTitle {...title} />
      )}
      {sectionTabs.length > 0 ? (
        <MarketingSubNav
          mode="anchor"
          sticky
          ariaLabel="Exhibition sections"
          items={sectionTabs}
          identity={{
            title: exhibition.title,
            meta: dateLabel,
            imageSrc: exhibition.coverUrl,
          }}
        />
      ) : null}
      <div className={cn(MARKETING_PAGE_SHELL, "flex flex-col gap-12 py-10 lg:gap-16 lg:pb-16")}>
        <ArtExhibitionFacts facts={facts} />
        <ArtExhibitionSpecialist contact={facts.contact} />
        {hasOverview ? (
          <div id="overview" className="mx-auto w-full max-w-3xl">
            <EditorialBlockRenderer body={body} />
          </div>
        ) : null}
        {works.length > 0 ? (
          <div id="works">
            <ArtSection id="works" title="Works">
              <ArtExhibitionWorks cards={works} favoriteAuth={favoriteAuth} />
            </ArtSection>
          </div>
        ) : null}
        {artists.length > 0 ? (
          <div id="featured-artists">
            <ArtSection id="featured-artists" title="Featured artists">
              <ArtExhibitionArtists artists={artists} />
            </ArtSection>
          </div>
        ) : null}
        {hasInstallationViews ? (
          <ArtSection id="installation-views" title="Installation views">
            <ArtExhibitionInstallationViews
              views={exhibition.installationMedia}
              exhibitionTitle={exhibition.title}
            />
          </ArtSection>
        ) : null}
        {press.length > 0 ? (
          <div id="press">
            <ArtSection id="press" title="Press">
              <ArtExhibitionPress items={press} />
            </ArtSection>
          </div>
        ) : null}
        <ArtGalleryTeamBand
          team={buildArtGalleryTeam({
            context: ended ? "pastExhibition" : "exhibition",
            subject: { slug: exhibition.slug, label: exhibition.title },
          })}
          viewer={viewer}
        />
      </div>
    </article>
  );
}
