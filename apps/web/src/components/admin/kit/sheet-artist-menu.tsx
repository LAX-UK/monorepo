"use client";

import {
  MarketingMegaMenuArtistRow,
  type MarketingMegaMenuArtistTile,
} from "@auction/marketing-ui/header/marketing-mega-menu-artist-row";
import { MarketingArtistCard } from "@auction/marketing-ui/marketing-artist-card";
import { MediaImage } from "@auction/marketing-ui/media/media-image";
import type { ReactNode } from "react";
import { SheetSection } from "./sheet-frame";

/** A flat painted picture, drawn inline so the sheet needs no image file or network. */
function pictureSrc(background: string, shape: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 152 190"><rect width="152" height="190" fill="${background}"/><circle cx="76" cy="84" r="38" fill="${shape}"/><rect x="26" y="132" width="100" height="26" fill="${shape}" opacity=".7"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** As real callers draw it: no alt (the card's link names it) and the name for the placeholder. */
function picture(name: string, background: string, shape: string): ReactNode {
  return (
    <MediaImage src={pictureSrc(background, shape)} alt="" placeholderTitle={name} sizes="152px" />
  );
}

/**
 * A picture that never arrives, so the tile holds the loading shimmer still. The address is a
 * reserved documentation one (RFC 5737) that nothing answers; the resolver rewrites it past the
 * image service, which would refuse an unknown host.
 */
function loadingPicture(name: string): ReactNode {
  return (
    <MediaImage
      src="never-arrives"
      alt=""
      placeholderTitle={name}
      sizes="152px"
      resolveSrc={() => "http://192.0.2.1/never-arrives.webp"}
    />
  );
}

const PORTRAIT_TILE: MarketingMegaMenuArtistTile = {
  id: "portrait",
  href: "#portrait",
  name: "Mara Quill",
  detail: "Swiss, b. 1956",
  portrait: picture("Mara Quill", "#cbbba4", "#7a5c3e"),
};

/** The artist has no portrait: a work shown whole on the work mat. */
const WORK_TILE: MarketingMegaMenuArtistTile = {
  id: "work",
  href: "#work",
  name: "Chronos Watch Company",
  detail: "Manufacturer",
  work: picture("A wristwatch", "#e9e5dd", "#3f4a5a"),
};

/** Neither a portrait nor a work: the established hatched placeholder with initials. */
const PLACEHOLDER_TILE: MarketingMegaMenuArtistTile = {
  id: "placeholder",
  href: "#placeholder",
  name: "Oskar Vance",
  detail: "Danish, 1902–1979",
};

const LONG_NAME_TILE: MarketingMegaMenuArtistTile = {
  id: "long",
  href: "#long",
  name: "Bartholomew Featherstonehaugh-Smythe",
  detail: "Coachbuilder",
  work: picture("A car", "#dfe3e6", "#8c2f39"),
};

const SIX_TILES: readonly MarketingMegaMenuArtistTile[] = [
  PORTRAIT_TILE,
  WORK_TILE,
  PLACEHOLDER_TILE,
  { ...PORTRAIT_TILE, id: "p2", href: "#p2", name: "Ines Calder", detail: "British, b. 1971" },
  { ...WORK_TILE, id: "w2", href: "#w2", name: "Aston Marque", detail: "Marque" },
  LONG_NAME_TILE,
];

function Panel({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-3">
      <p className="text-staff-xs font-medium text-staff-muted">{label}</p>
      <div className="overflow-x-auto rounded-md border border-nav-border bg-surface p-6">
        {children}
      </div>
    </div>
  );
}

function Row({ tiles }: { tiles: readonly MarketingMegaMenuArtistTile[] }) {
  return (
    <MarketingMegaMenuArtistRow
      heading="Featured artists"
      viewAllHref="#featured"
      viewAllLabel="View all featured"
      tiles={tiles}
    />
  );
}

/**
 * The picture tiles of the lax bid Artists menu: the artist card at its menu size, and the row
 * that holds up to six of them. How many show follows the width: 4 from 1024px, 5 from 1280px,
 * 6 from 1440px.
 */
export function SheetArtistMenu() {
  return (
    <SheetSection
      id="artist-menu"
      title="Artists menu tiles"
      description="The artist card at the menu size (152 by 190 picture, the name as one link, one muted line) and the row that holds up to six. Four tiles show from 1024px, five from 1280px, six from 1440px. Fewer tiles sit at the left at the same size."
      densities={["client"]}
    >
      {() => (
        <>
          <Panel label="Row of six: a portrait, a work on the mat, the placeholder, and a long name">
            <Row tiles={SIX_TILES} />
          </Panel>
          <Panel label="Row of two">
            <Row tiles={[PORTRAIT_TILE, PLACEHOLDER_TILE]} />
          </Panel>
          <Panel label="Single tiles: portrait, work on the mat, placeholder, picture still loading">
            <div className="flex flex-wrap gap-6">
              <MarketingArtistCard
                density="menu"
                href="#portrait"
                name="Mara Quill"
                facts="Swiss, b. 1956"
                portrait={PORTRAIT_TILE.portrait}
              />
              <MarketingArtistCard
                density="menu"
                href="#work"
                name="Chronos Watch Company"
                facts="Manufacturer"
                work={WORK_TILE.work}
              />
              <MarketingArtistCard
                density="menu"
                href="#placeholder"
                name="Oskar Vance"
                facts="Danish, 1902–1979"
              />
              <MarketingArtistCard
                density="menu"
                href="#loading"
                name="Ines Calder"
                facts="British, b. 1971"
                portrait={loadingPicture("Ines Calder")}
              />
            </div>
          </Panel>
        </>
      )}
    </SheetSection>
  );
}
