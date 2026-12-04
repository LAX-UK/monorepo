import { NOT_FOUND_COPY } from "@/components/not-found/not-found-copy";
import { ArtistDetailView } from "@/components/sections/artists/artist-detail-view";
import { loadArtistDetailMetadata } from "@/lib/marketing/artist-page.seo";
import { loadArtistDetailPage } from "@/lib/marketing/load-artist-detail-page";
import { isRecordId } from "@/lib/routing/record-id";
import { metadataForNotFound } from "@/lib/seo/metadata-factory";
import type { Metadata } from "next";

type PageProps = {
  params: Promise<{ slug: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id, slug } = await params;
  if (!isRecordId(id)) return metadataForNotFound(NOT_FOUND_COPY.artist.documentTitle);
  return loadArtistDetailMetadata(id, slug, await searchParams);
}

export default async function ArtistPage({ params, searchParams }: PageProps) {
  const { id, slug } = await params;
  const data = await loadArtistDetailPage({ id, slug, searchParams: await searchParams });
  return <ArtistDetailView {...data} />;
}
