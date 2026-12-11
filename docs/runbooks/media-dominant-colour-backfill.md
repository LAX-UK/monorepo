# Picture main-colour backfill

Each stored picture keeps its main colour (`dominant_hex`, lowercase `#rrggbb`) in `media_asset`
(Bid) and `shop_media_asset` (Shop and Art). A card uses it to paint a plate in the work's own
colour while the picture loads: the blur preview comes first, then this colour, then the hatched
placeholder. Pictures uploaded or measured from now on get the colour automatically; the backfill
fills the pictures that were there before.

Nothing displays the colour yet. The backfill is safe to run at any time after the migration.

## What it does

Both scripts walk the pictures that have no colour, a group of 50 at a time and in key order, read
each picture, and store its colour. The colour is the one most of the picture is made of, the same
colour a sale cover keeps as its dominant colour.

- **Bid** (`apps/worker/src/scripts/backfill-dominant-colour.ts`, `backfill:dominant-colour` in
  `@auction/worker`): pictures in LAX storage and pictures held as full https addresses.
- **Shop and Art** (`apps/shop-api/src/scripts/backfill-media-dominant-colour.ts`,
  `backfill:media-dominant-colour` in `@auction/shop-api`): active pictures in Shop's media
  storage. The worker role has no access to Shop's media table, so this half runs from the Shop API.

A colour that is already set is never changed. A picture that cannot be read (gone from storage,
not an image, an address that refuses) is reported and passed once; it does not stop the run. A
second run only finds what is still empty.

## Running it

The environment is each app's own: the database URL and, to apply, the storage settings for the
environment.

Dry run, the default. It counts the pictures with no colour and reads and writes nothing:

```bash
pnpm --filter @auction/worker backfill:dominant-colour
pnpm --filter @auction/shop-api backfill:media-dominant-colour
```

The report shows how many pictures are missing, for Bid split into `stored` and `external`.

Apply, after reading the dry-run counts:

```bash
pnpm --filter @auction/worker backfill:dominant-colour -- --apply
pnpm --filter @auction/shop-api backfill:media-dominant-colour -- --apply
```

`--limit=N` visits at most N pictures, for a first small run. Each run starts again from the first
picture with no colour, so a picture that cannot be read and sits at the head of the list is passed
again by every limited run; a run without a limit passes it once.

The apply report lists `visited`, `filled`, `alreadySet` (another writer set it first) and
`unreadable`, and each unreadable picture is printed as it is passed.
