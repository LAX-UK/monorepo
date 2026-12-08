import { ListPageSkeleton } from "@auction/staff-ui";

export default function ArtworksLoading() {
  return (
    <ListPageSkeleton
      title="Artworks"
      columns={[
        "Image",
        "Title",
        "Run",
        "Edition facts",
        "Edition price",
        "Sold on",
        "Status",
        "Last changed",
      ]}
    />
  );
}
