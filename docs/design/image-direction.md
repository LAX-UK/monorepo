# Images across LAX: one viewer, blur-up loading, aspect table, alt text, see it at scale

Status: approved 11 December 2026 (IM1–IM27 and the question defaults, as recommended). Written from a read of main at fb951cbe3. The mockups referred to below were reviewed separately and are not reproduced here.

Images across LAX: one viewer, pictures that arrive in their own colour, and a rule for every frame

On 11 Dec the image direction was approved from the design audit: one shared viewer, blur-up loading from the stored previews, a written aspect table and one alt-text rule. "See it on a wall" was approved as a direction too. Under the design-first rule, the detailed design comes back to you before anyone writes code. This page is that design.

It was written from a read of main ( fb951cbe3 , 11 Dec). Every "today" statement points to a file. The mockups are drawn, not screenshots: this review ran with no browser and no dev server, so the "before" pictures are drawings made from the code, and the page itself was not render-checked in a browser (see the limits at the end).

## In short

One viewer for every artwork and lot (IM1–IM13). Today there are three. lax bid uses a library viewer on black. lax shop uses an old dialog with a single 2x zoom step. lax art has no full-screen view and no zoom at all. They become one ArtworkViewer in the shared marketing kit. The work sits on the page colour with a one-line caption, a 44px round close, pinch and double-tap zoom, arrow keys and a thumbnail strip. It opens from the page picture with the lax bid 360ms morph.

Nothing is lost . The keep list below names every feature of the three viewers today and where each one lands, including lax bid's video slides, its full-resolution zoom and its hatched loading state, and lax shop's keyboard panning and to-scale slide.

Pictures arrive in their own colour (IM14–IM17). Every picture that has a stored blur preview starts as that blur and sharpens over 700ms. The first-screen picture is never blurred or faded, so page speed is protected. Where there is no preview, a plate in the work's main colour is shown; where there is neither, the hatched placeholder stays as it is today. The data is mostly there already: lax bid's lot lists carry the preview but the cards ignore it, while lax shop, lax art and lax account cards need one optional field added to their responses.

One rule per frame (IM18–IM20). Cards and rails are 4:5 on the mat, thumbnails are square with the whole work shown, and the artwork page is never cropped. Covers keep the band heights you approved in BX6 on the same day, not a literal 21:9. 29 current uses change; the rest stay, each with a reason.

Alt text that describes the work (IM21–IM23): "Evening sky over the Thames, by Ada Moreau, 2019. Oil on canvas." It comes from one helper and is built on the server. Of the 102 empty alts on public pages (plus 5 that fall back to empty), almost all are correct: they sit on card pictures whose link already names the work. A new lint check keeps it that way.

See it on a wall (IM24–IM26). lax shop already draws editions to scale beside a 1.7m figure. That drawing moves into the viewer, gains a sofa, and reaches lax art. lax bid follows only for lots with a size in centimetres, which lots do not store today (question 4).

Home stays under its limit (IM9, IM27). The viewer never sits in the start-up JavaScript of any page. It loads when someone reaches for it. Two PRs touch Home's 400.7 KB ratchet (blur-up and the motion helper), and each must show Home's number unchanged.

## Today: three viewers

Drawn from the code, not screenshots. Each product opens its pictures differently, with different gestures, close buttons and zoom.

Left: lax bid's lot page and quick look open GalleryLightbox ( apps/web/src/components/gallery/engine/gallery-lightbox.tsx ), which wraps the yet-another-react-lightbox library on an opaque black backdrop with small library icons. Middle: lax shop's ArtworkImageViewer ( apps/shop/src/components/artwork/artwork-image-viewer.client.tsx ) sits on the old @auction/ui/components/dialog , with a "Zoom in / Fit to screen" toggle at 2x. Right: lax art's ArtArtworkGallery and ArtArtworkMobileGallery have a stage and thumbnails, but no full-screen view and no zoom.

lax bid lax shop lax art

Viewer Library lightbox, lazy-loaded ( lot-media.tsx ; quick look; sale-day gallery) Own code on the old dialog None

Zoom Pinch, wheel, double-tap, up to 3x the picture's pixels One step: whole picture or 2x the screen width None

Backdrop Opaque black ( lightbox-styles.ts ) Shop viewer overlay n/a

Close Library icon, about 40px Dialog close n/a

Caption The alt text (often the bare title) "Title · Image 2 of 5" in the bar n/a

Reduced motion Honoured in quick look; not on the lot page, where LotMedia passes no animation setting No animation to reduce n/a

## Keep list: what each engine does today, and where it lands

Every row was read in the code. Nothing here is dropped without a decision; the two retired items are dead code today.

Feature today Where In the new viewer

Pinch, wheel and double-tap zoom up to 3x the picture's own pixels bid gallery-lightbox.tsx ( maxZoomPixelRatio: 3 ) Kept: same cap (IM5)

Zoom loads the full-resolution original, never the resized copy bid gallery-lightbox.tsx ( resolveMediaSrc ) Kept: the stage shows a sized copy, and zooming past 1x swaps in the original

Thumbnail strip, counter, captions bid (library plugins) Kept: kit strip, "2 of 5", one-line caption (IM4)

Fullscreen button bid (library plugin) Kept on desktop only, where the browser allows it; phones are already full screen

Close on a click outside the picture bid closeOnBackdropClick Kept: a click on the empty page colour closes, but a click on the picture does not

Loops when there are several pictures; no arrows for one bid carousel.finite Kept

The stored blur shows while the full picture loads bid ( slide.placeholder ) Kept, and extended to every product (IM14)

Hatched LAX placeholder instead of a spinner or error icon bid lightbox-render.tsx Kept: hatch for loading without a preview, and for failure with "Try again"

Page scroll locked while open bid (body overflow) Kept, using the lock that the shared smooth-scroll layer already watches ( smooth-scroll/scroll-lock.ts ), so smooth scrolling (Lenis) is not touched

Video slides with poster, controls and caption; preloads on hover bid media-lightbox.tsx , sale-day gallery Kept: a video slide kind (IM11); the library leaves the codebase

Viewer index follows the page (open at the picture you were on) bid lot-media.tsx ; shop onIndexChange Kept, both ways: closing leaves the page on the last picture viewed

Department layouts on the lot page (single, angles, angles with zoom, faces, swipe, spread) bid lot-media-plan.ts Unchanged: these are the page stage, not the viewer. All open the same viewer

"Zoom in" / "Fit to screen" as a real button, not only a gesture shop viewer Kept (IM5)

When zoomed, the arrow keys move around the picture; mouse drags it; touch scrolls it shop viewer Kept (IM5)

Zoom resets to fitted on a new picture or a fresh open shop viewer Kept

Title and "Image 2 of 5" read as the dialog's name shop viewer DialogTitle Kept, as the screen-reader name (IM7)

Focus goes back to what opened the viewer shop viewer returnFocus ; bid use-gallery-focus-return.ts Kept, through the kit dialog's return-focus rule

Page stage: whole view, detail views, then "To scale" as a slide with a ruler thumbnail shop artwork-gallery.client.tsx , artwork-scale-figure.tsx Kept on the page, and added to the viewer as "See it on a wall" (IM24)

Framed preview drawn round the whole view, with its note shop useFramedPreview Kept on the page stage; the viewer shows the photograph as taken

Thumbnails: roving focus, arrows, Home and End shop page stage Kept in the viewer strip and on the page

Stage shaped like the work (ratio from its size, kept between 3:4 and 16:10) art art-artwork-gallery.client.tsx Kept on the page (IM18 "artwork page never cropped")

Phone: swipe carousel with dots, floating Share, "More options" sheet art art-artwork-mobile-gallery.client.tsx Kept on the page; a tap on the picture now opens the viewer (IM12)

"All 12 images" sheet with long-press, thumb pile, counter pill, hover scale bid old LotGallery tree ( components/gallery/lot-gallery.tsx and parts/* ) Retired. Dead code: only LotImageArea reaches it, and nothing imports LotImageArea . Deleted in PR 6 (IM10)

## Decisions

Each decision has one recommended option, with alternatives only where the choice is real. If you approve the page, the build uses the recommended option.

### A. The viewer

IM1 One ArtworkViewer , in the shared marketing kit, on its own import path Recommended

Where packages/marketing-ui/src/artwork-viewer/ , exported only as @auction/marketing-ui/artwork-viewer and never from the package's main index. The marketing kit already holds MediaImage , the placeholder, the scroll lock and the theme morph, and all three public products use it. A test fails if the main index ever re-exports the viewer, because that is how it could slip into Home's start-up code.

Shape type ViewerSlide =

| { kind: "image"; src: string; zoomSrc?: string; alt: string;

width?: number; height?: number; blurDataURL?: string; plate?: string }

| { kind: "video"; src: string; poster?: string; caption?: string }

| { kind: "wall"; scale: WallScale; imageSrc: string | null };

type ViewerCaption = { title: string; artist?: string; year?: string;

medium?: string; size?: string };

<ArtworkViewer

open index slides caption

onIndexChange onOpenChange

morphFrom?: HTMLElement | null // the page picture it grows from

label: string // "Evening sky over the Thames"

/>

useArtworkViewer() → { open(at, fromEl), viewerProps }

preloadArtworkViewer() // call on pointer enter, focus or touch start

ArtworkViewerLazy // the dynamic import, for pages

Inside Small parts, each with one job: ViewerStage (zoom and pan surface), ViewerChrome (count, close, zoom, wall), ViewerCaption , ViewerStrip , WallScene , and a pure zoom-math.ts (clamp, focal zoom, pan bounds) with unit tests. Slide kinds render through a registry, so adding one later does not touch the others.

Alternative Put it in the staff kit ( packages/ui/src/lax ). Not recommended: staff screens have no need for it, and the staff kit is imported by every admin page.

IM2 Our own small zoom and swipe engine; the lightbox library leaves Recommended

What Pointer events and a CSS transform (scale and translate) on one layer, with the maths in a pure module. lax shop's viewer already does panning, keyboard moves and a zoom toggle this way. The new engine adds pinch at the midpoint of two fingers, double-tap at the tapped point, and trackpad pinch (ctrl + wheel). The kit Dialog supplies the focus trap, Escape and return focus, so there is one accessibility model, not two.

Why The library brings its own portal, focus handling, global CSS and icons. lax shop's keyboard panning and the 44px chrome would have to be bolted onto it. One engine we own is easier to make perfect in every state, and it is smaller.

Risk Pinch is the hard part. PR 1 must ship with a gesture test page in Playwright (touch emulation: pinch, double-tap, swipe, pan at the edges) and a real-phone check before any product moves.

Alternative Keep the library inside kit chrome. It is quicker to start, but it adds a dependency to lax shop and lax art and leaves two focus systems. Not recommended.

IM3 The work sits on the page colour, not on black Recommended Changes lax bid's black backdrop

What The stage uses the canvas colour ( --lax-canvas : #f7f7f6 in light, #111313 in dark) and is fully opaque. The approved E1 direction says the work sits centred on the page colour. lax bid's black was chosen so that nothing of the page shows through ( lightbox-styles.ts ). An opaque page colour keeps that guarantee.

Why It matches lax art's quiet gallery look, and the work keeps the same surround it had on the page. In dark mode the canvas is near-black anyway.

Alternative Black in both themes, like a cinema. Not recommended for light mode, because the jump from a white page to black is the loudest moment in an otherwise calm flow.

IM4 Chrome: count top left, 44px round buttons top right, one caption line, strip below Recommended

Desktop "2 of 5" top left. Top right, in order: "See it on a wall" (only when a size is known), Zoom (round, 44px), Close (round, 44px, always last and furthest right). Previous and next sit as 44px round buttons at mid-height on the left and right edges. The caption is one centred line under the work. The strip of 48px square thumbnails sits under the caption, centred, with the current one ringed in ink.

Phone Close is top right and the count top left. The caption sits under the work over two or three lines (title and artist, then medium and size, muted). A row with "See it on a wall" and Zoom follows, then the strip, which scrolls sideways. No side arrows on phones: swipe and the strip do that job.

Chrome stays The controls do not hide on a timer. On phones, while zoomed, a single tap hides or shows them, so the detail can fill the screen.

One picture No count, no arrows, no strip.

Alternative Auto-hiding chrome, as many photo apps do. Not recommended: hidden controls fail people who are unsure how to leave.

IM5 Gestures and keys Recommended

Input Fitted (1x) Zoomed

Pinch (touch or trackpad) Zooms around the fingers, up to 3x the picture's own pixels Zooms in or out; below 1x it springs back to fitted

Double-tap or double-click Zooms to 2.5x at that point (or the cap, if lower) Back to fitted

Swipe left or right Next or previous picture Pans; it never changes the picture

Swipe down (phone) Closes Pans

Drag with the mouse Nothing Pans

← → Previous or next Pans by 10% of the view

↑ ↓ Nothing Pans

+ / − / 0 Zoom in a step / out a step / fit Same

Home / End First / last picture Same

Esc Closes Closes (one press always leaves, as in lax shop today)

Pan stops at the picture's edges, with no rubber-band overshoot. The zoom button gives the same result as double-tap, so zoom never depends on a gesture.

IM6 Open with the 360ms morph; close on the exit token Recommended

Open The page picture you pressed grows into the viewer's stage through a view transition. It runs on --lax-motion-morph (360ms) with --lax-ease-emphasize , the timing of lax bid's card-to-lot morph. It is a new marked kind, <html data-view-transition="viewer"> , with its own rules in marketing-header.css and its own case in the view-transition CSS spec.

Close A fade on --lax-motion-exit (140ms), with no morph back. A reverse morph at 140ms looks like a snap, and the page picture may have scrolled out of view.

Shared helper Today's page-change helper ( apps/web/src/lib/view-transition-runtime.ts ) moves next to the theme morph in packages/marketing-ui/src/motion/ , so lax shop and lax art can use it. On main the helper is imported by the catalogue lot views and the lot list row; whether any of that reaches Home's start-up code was not measured here, so PR 2 is treated as touching Home's ratchet and must show Home's number unchanged.

No support In browsers without view transitions, the viewer fades in over --lax-motion-enter (200ms).

IM7 Focus and screen readers Recommended

Dialog The kit Dialog with a new placement="full" : role="dialog" , aria-modal , focus trap, Escape, and focus back to the opener (or to the page's current thumbnail, if the opener has left the page). Its name is the work: "Evening sky over the Thames, images".

First focus The stage, which is a labelled region, so the arrow keys work at once and a screen reader hears the name and "Image 2 of 5". Tab order: Close, Zoom, See it on a wall, Previous, Next, then the strip.

Announcements A polite live region reads "Image 3 of 5. Evening sky over the Thames, by Ada Moreau, 2019. Oil on canvas." on each change, "Zoomed in. Drag or use the arrow keys to look around." and "Fitted to screen."

Strip A list of buttons named "Image 2 of 5", with aria-current on the one shown, and one tab stop with arrow keys inside (as lax shop does today).

IM8 Reduced motion Recommended

No morph, no slide animation, and zoom steps jump instead of easing. The viewer appears and leaves at once. The tokens already drop to 0ms under reduced motion ( lax-system.css ). This also fixes today's lot page, which ignores the setting.

IM9 Never in any page's start-up JavaScript; loaded on intent Recommended

Rule Pages import only ArtworkViewerLazy and preloadArtworkViewer . The chunk starts loading when a pointer enters, or focus reaches, a picture or its "View larger" button, and on the first touch. "Only on artwork and lot pages" cannot be literal: quick look opens the viewer from Home's lot cards. Quick look is already a lazy chunk, and the viewer becomes a lazy chunk inside it.

Proof Every viewer PR shows the route budget output for Home (399.7 KB today against 400.7 with tolerance), the lot page and quick look. The lot page should go down when the library leaves.

IM10 Retire the dead old lax bid gallery Recommended

Delete components/gallery/lot-gallery*.tsx , context/ , hooks/ and parts/ , and sections/artwork/{artwork-image-stage, redesign/lot-media-block, online/lot-image-area}.tsx . Nothing imports LotImageArea , so none of it renders today. Its "All 12 images" sheet is not carried over, because the strip covers the same need. This also removes lot-media-block.tsx 's size parser, which reads the first number as the width (see question 4).

IM11 Video is a slide kind; the sale-day gallery moves too Recommended

Native <video controls playsinline> with its poster, and the caption under it. There is no zoom or wall view on video. With this, the library can be removed from apps/web/package.json .

Alternative: leave the sale-day gallery on the library. Not recommended: two viewers would remain.

IM12 lax art gets the viewer, which needs a Figma frame first Recommended Art Figma decides screens

On desktop, a click on the stage or a new "View larger" button (bottom right of the stage, the same as lax bid's) opens the viewer. On phones, a tap on the carousel picture opens it; Share and More options stay where they are. Because lax art's screens are decided in Figma, PR 8 starts with the viewer frame added to the lax art Figma file, drawn from this page.

IM13 lax shop keeps its page stage; only the dialog is replaced Recommended

The whole, detail and "To scale" slides, the framed preview and the thumbnails stay on the page. The expand button becomes the shared "View larger" button. The viewer gains the wall view (IM24), so "To scale" can be seen at full size.

### B. Blur-up loading

IM14 Every picture with a stored preview starts as that blur and sharpens over 700ms Recommended Touches Home's ratchet

How MediaImage (client, .server and server-fill ) draws the preview as a plain background layer under the picture, which costs no JavaScript. The picture fades in over it on --lax-motion-media (700ms) with --lax-ease-decelerate . Today, when a preview is passed, Next's own blur is used and there is no fade at all; without one, lazy pictures fade over 200ms ( image-fade.css ).

Never on the first screen A picture marked priority (the largest one, which sets the page-speed score) gets no blur and no fade, as today. Other first-screen pictures ( loading="eager" ) show the blur but do not fade; they swap when ready. Only lazy pictures fade.

CSS-first The change is CSS in packages/ui/src/lax/image-fade.css and the combined card-zoom rule in hover-press.css (which lists the fade's timing and must change with it), plus one wrapper element in MediaImage . No new script runs on Home. PR 3 must show Home's number unchanged.

IM15 Fallback order: blur, then the work's main colour, then today's hatch Recommended

Order 1. The stored preview. 2. A plate in the picture's main colour, stored as a hex value. 3. Today's hatched loading placeholder, unchanged. A missing or failed picture always shows the hatch, as approved on 8 Dec.

Main colour No product stores it today. Sale covers have one, from the cover analysis ( packages/domain/src/cover-analysis.ts ), but ordinary media do not. Add a nullable dominant_hex column to media_asset (lax bid) and shop_media_asset (lax shop and lax art). The image worker fills it at upload, using the same image tool that already makes the preview, and a backfill job (on the pattern of backfill-cover-data.ts ) fills old rows.

Alternative Average the blur preview in the browser. Not recommended: it needs script on every card.

IM16 The data path: small, optional fields, added without breaking anything Recommended

Product What the API returns today Change

lax bid lot pages Populated: imageAssets[] with width, height and preview ( media-presenters.ts , MediaAssetEnricher ) None. The viewer and stage already receive it

lax bid lot cards and lists Populated: list rows carry imageAssets too ( media-presenters.ts list mappers; sale-list-row.ts ) Pass imageAssets[0].blurDataURL into the card's MediaImage . Web-only; no API change

lax shop and lax art artwork pages The field exists and is populated for uploads: PublicArtworkImage.blurDataUrl , filled by the upload handler ( makeLqip ) and read by drizzle-artwork-catalogue.repository.ts . lax shop's page drops it ( buildGalleryImages keeps only url and alt), and so does lax art's composer Keep it in both view models

lax shop and lax art cards Missing: PublicArtworkSummary has only imageUrl . The cover fallback for works without a primary image writes blurDataUrl: null ( public-artwork-rows.ts ) Add optional imageBlurDataUrl and imagePlate to the summary, and fill the fallback from the asset row

lax account portfolio Missing: LaxPortfolioItemV1.image is a bare URL ( packages/lax-ecosystem/src/lax-portfolio-contract.v1.ts ), drawn by a plain <img> in work-thumbnail.client.tsx Add optional imageBlur and imagePlate to the v1 contract (additive, so older senders still pass), and have lax bid and lax shop fill them

Size guard: list responses include a preview only when it is under 1 KB (they are usually 300–600 bytes). A grid of 48 cards then adds at most about 48 KB of HTML before compression, and much less after.

IM17 Reduced motion: keep the rule you approved in MO15 Recommended Differs from the audit's wording

The audit said "an instant swap under reduced motion". The approved motion rule (MO15, in image-fade.css ) is different: public products keep a 120ms opacity fade, and lax account and the staff tools swap at once. Opacity is not movement, so the recommendation is to keep MO15. The blur never animates: under reduced motion it is simply replaced.

Alternative: an instant swap everywhere, as the audit wrote. This is fine too, but it reopens an approved rule.

### C. The aspect table

IM18 One table in docs/DESIGN_SYSTEM.md , with a ratio per job Recommended

Cards (lots, works, editions) are 4:5, with the work contained on the mat. Rails are 4:5. Thumbnails are 1:1 with the whole work contained, never cropped. The artwork and lot page stage takes the work's own shape and is never cropped. Editorial and feature pictures are 4:3 (the most common ratio today), and pictures inside stories are 3:2. Film and press video is 16:9. Skeletons copy the shape of what they stand in for. The full list of current uses, with a verdict for each, is in the aspect table section .

IM19 Covers keep their approved heights; 21:9 and 4:5 become the crop guides Recommended Reconciles the audit with BX6

Conflict The audit says covers are 21:9 on desktop and 4:5 on phones. But on the same day you approved BX6: page-title cover bands are 500px on desktop and 320px on phones ( MarketingPageTitle today: 400/500px). The Home cover has its own approved boxes ( COVER_BOXES : 1440×640, 1920×720 wide, 375×340 phone). A literal 4:5 phone cover would be 469px tall and push the sale's lots below the fold.

Recommendation Keep the approved heights. In the staff cover editor, 21:9 (desktop) and 4:5 (phone) become the focal-point guides, so the important part of the picture survives every band.

Alternative Literal 21:9 and 4:5 bands. This reopens BX6 and the Home hero design.

IM20 lax bid's department layouts on the lot page stay Recommended

The lot page stage is 5:4 on phones and square on desktop, with the work contained on the mat. Swipe galleries for cars are 3:2, and coins sit side by side at 4:3. These are stage shapes chosen per department (approved 2 Dec, onsite lot page), and the picture inside is never cropped. Product lots (watches, jewellery) fill their frame by design, and they open in the viewer uncropped.

### D. Alt text

IM21 One helper: "Title, by Artist, year. Medium." Recommended

Where artworkAlt() in packages/domain (pure, with tests), called on the server when a page's view model is built, so no client code grows.

Rules Missing parts are left out, with their punctuation. Lots have no year field today ( packages/types/src/lot.ts ), and the artist comes from the artist registry. If staff have written alt text for a picture, theirs wins. Second and later pictures add "Image 2 of 4" after the title and artist only: "Evening sky over the Thames, by Ada Moreau. Image 2 of 4." Departments without an artist read naturally: "Steel diver's wristwatch, 1968. Stainless steel, 40 mm."

Replaces Three formats today: lax bid's "Title — image 2 of 5" or the bare title ( toGalleryImages ), and lax shop and lax art's "Title by Artist".

IM22 Empty alt only for duplicates and decoration Recommended

A picture inside a card whose link already names the work is a duplicate, and gets alt="" . That is the written rule in packages/marketing-ui/src/card-link.tsx , and it is correct. The same goes for a thumbnail inside a button that is named "Image 2 of 5", and for pictures behind text or purely for mood. The main picture of a work or lot is never empty: the five places that fall back to ?? "" change to the helper.

IM23 A lint check keeps it that way Recommended

scripts/check-artwork-alt.mjs with its own test, run as lint:artwork-alt like the other root checks. In the artwork, lot, gallery, viewer and card folders, an image's alt must be either a call to artworkAlt or the empty string followed by a reason comment ( {/* alt: duplicate of card title */} ). ?? "" and || "" on artwork pictures fail. It starts as a ratchet: the existing correct empties get their reason comment in the same PR.

### E. See it at scale

IM24 "See it on a wall" in the viewer, built from lax shop's drawing Recommended

What lax shop already draws editions to scale beside a 1.7m figure, in centimetres, with no resizing for effect ( artwork-scale.presenter.ts , artwork-scale-figure.tsx ). It moves to the kit as wallScene() (pure) and WallScene (drawing), and gains a simple 2m sofa outline in the same ink lines. The work hangs with its centre at 150cm, and never lower than 60cm off the floor or 25cm above the sofa back.

In the viewer A "See it on a wall" button that toggles to "Back to the picture". On lax shop's page the "To scale" slide and its ruler thumbnail stay, and use the same drawing.

Not No camera, no AR and no photo of a room: just one quiet drawing, in the hatched placeholder's line style.

IM25 Which size is drawn Recommended

Originals (lax art): the work's height and width ( heightCm , widthCm ; already in PublicArtworkDetail ). Editions (lax shop): the size the buyer receives, which is the chosen print size ( printSize , read with parseSheetSizeCm ), or the framed size when a frame is chosen. Today lax shop draws the original's size, which can differ from the print. Lots: only when a size in centimetres is stored (IM26). Nothing is drawn when a size is missing or implausible (over 10m, as today); the button is then hidden.

IM26 Rollout: lax shop and lax art first, then lax bid's wall departments Recommended

lax bid lots store size as free text ( lots.dimensions , for example "120 x 90 cm"), plus an optional framed width and height in centimetres. There is no reliable height and width for unframed works. The wall view on lots therefore waits for numeric sizes on lots (question 4). Until then it shows only for lots with a framed size, in Wall-style departments.

### F. Order and budget

IM27 Shared pieces first; every PR shows the route budgets Recommended

The kit viewer and the blur layer ship first. Then each product moves, one PR each. PRs that change MediaImage , image-fade.css or the motion helper are marked "touches Home" and must show Home at or under 400.7 KB in the PR body. See the PR plan .

## Mockups

Drawn as SVG from LAX tokens (canvas, paper, ink and line colours from lax-system.css ). The work and its maker are invented for the mockup. Use the switch at the top to see the dark versions. Fonts in the drawings fall back to the system font, because a picture file cannot load the page fonts.

1. The viewer

1440. Count top left. "See it on a wall", Zoom and Close top right (44px round). Previous and next at the edges. One caption line, then the strip, with the current picture ringed. The work sits on the page colour.

375. Close top right. The caption sits under the work, with the medium and size muted. "See it on a wall" and Zoom share one row, and the strip scrolls sideways.

2. Every state

States. 1 Loading: the stored preview, blurred. 2 Zoomed: "Fit to screen" and a small map of where you are. 3 Could not load: the hatch, the sentence and "Try again". 4 One picture: no count, arrows or strip. 5 A watch lot: the studio ground, an uncropped object, a caption with no "by Artist", and no wall button. 6 Video from the sale-day gallery. Not drawn: offline (as 3, with "You're offline. The picture will load when you're back online.") and opening (the morph, IM6).

3. Blur-up

A card in three frames, then the reduced-motion case. The first-screen picture never does this: it paints at once (IM14).

4. See it on a wall

1440. The work at 120 × 90 cm above a 2m sofa, beside a 1.7m figure, all in centimetres on one scale. Ink lines only.

375. The same scene fitted to the width, with the caption under the floor line and "Back to the picture".

5. The aspect table, drawn

The same portrait work in each frame. Cards, thumbnails and the page always show it whole; only covers and editorial frames crop, and covers crop around the staff focal point.

## Exact copy

Where Text

Button on every artwork and lot stage View larger

Viewer name (screen readers) {Title}, images

Count 2 of 5

Close button (screen readers) Close

Zoom button Zoom in · Fit to screen

Arrows (screen readers) Previous image · Next image

Strip buttons (screen readers) Image 2 of 5 · On a wall

Wall button See it on a wall · Back to the picture

Caption Evening sky over the Thames, by Ada Moreau, 2019 · Oil on canvas · 120 × 90 cm

Caption, object lot Steel diver's wristwatch, 1968 · Stainless steel, 40 mm

Announcement on change Image 3 of 5. Evening sky over the Thames, by Ada Moreau, 2019. Oil on canvas.

Announcement on zoom Zoomed in. Drag or use the arrow keys to look around. · Fitted to screen.

Picture failed This picture could not load. [Try again]

Offline You're offline. The picture will load when you're back online.

Wall caption 120 × 90 cm, drawn to scale above a 2 m sofa, beside a 1.7 m figure.

Wall caption, large work (no sofa) 320 × 240 cm, drawn to scale beside a 1.7 m figure.

Wall, screen-reader description Evening sky over the Thames, 120 cm high and 90 cm wide, drawn on a wall above a sofa, beside a figure 1.7 m tall.

Wall, framed edition Framed, 62 × 52 cm, drawn to scale above a 2 m sofa, beside a 1.7 m figure.

Sizes read height × width, the order lax shop and lax art print today. Sentence case, no text under 12px, product names in lower case in running text.

## Aspect table: every current use outside 4:5 and square

This list was found by searching main for aspect-[…] , aspect-video , aspect={[…]} and CSS aspect-ratio across lax bid's public pages, lax shop, lax art, lax account and the shared kits. Staff pages are left out. The 4:5 and square uses already match the table and are not listed. "Figma" means lax art's Figma file has to change first.

Now File What it is Verdict

16:10 apps/web/src/components/sections/archive/archive-lot-card-hero.tsx:54 Archive lot card Change to 4:5 on the mat, like every lot card

16:10 and 16:9 apps/web/src/components/sections/sales/card/sale-card-media.tsx:20–21 Sale card cover Change to one ratio, 4:3 (feature)

16:9 apps/web/src/components/marketing/sale-card-editorial.tsx:62, 76 Sale card, editorial variant Change to 4:3, the same as the sale card

16:10 apps/web/src/components/sections/press/press-day-media-rail.tsx:36 Sale-day photo rail Change to 4:3

16:10 apps/web/src/components/marketing/venue-map-card.tsx:91 Map card Change to 4:3, the same as the venue card

16:10 apps/web/src/app/(marketing)/press/loading.tsx:60 , sales/(index)/loading.tsx:95 , components/marketing/marketing-list-skeleton.tsx:26 Skeletons Change : copy the card they stand for (4:3)

16:9 apps/web/src/app/(marketing)/artists/loading.tsx:55 , sales/[slug]/[id]/loading.tsx:29 , components/marketing/marketing-route-loading.tsx:17 , marketing-list-skeleton.tsx:15 Skeletons Change : copy what they stand for

16:9 apps/web/src/components/sections/artists/catalog-artist-views.tsx:133 Artist directory view Check : a portrait is square, a work is 4:5

3:4, 676/400 apps/web/src/components/sections/home/skeletons/home-skeleton.tsx:22, 73 Home skeleton Change to the real Home boxes. Touches Home

21:10, 8:11 packages/marketing-ui/src/marketing-editorial-card.tsx:10–11 Editorial card wide and tall variants Change : wide to 21:9 (lax art's editorial header), tall to 4:5

33:32 (the one-off 1.03) packages/marketing-ui/src/marketing-venue-card.tsx:30 Venue card Change to 4:3, its other variant

288:295 packages/marketing-ui/src/marketing-category-tile.tsx:39 , apps/art/src/components/catalogue/art-object-type-tiles.tsx:33 Category tiles Change to 1:1 (a 2% shift). Figma

8:11 apps/art/src/components/artist/art-artist-biography.tsx:27, 31 Artist portrait Change to 4:5. Figma

4:3 apps/art/src/components/catalogue/art-artwork-list.tsx:40 Artworks list view thumbnail (crops the work) Change to square, whole work. Figma

5:6, cover crop apps/art/src/components/artwork/art-artwork-gallery.client.tsx:79 Artwork page thumbnails (crops the work) Change to square, whole work. Figma

1:1 apps/art/src/components/artwork/art-shop-editions.tsx:37 Editions rail on an artwork page Change to 4:5 on the mat (rails are 4:5)

16:9, 4:3 apps/art/src/components/layout/art-route-skeletons.tsx:57, 77, 95 Skeletons Change : copy what they stand for

5:4 / square apps/web/src/components/lot-page/lot-media/{single-view, angles-view, lot-media-parts}.tsx , lot-page-skeleton.tsx Lot page stage Stays (IM20): the stage box; the work is contained

3:2 apps/web/src/components/lot-page/lot-media/swipe-view.tsx:53 Car swipe gallery Stays (IM20)

4:3 apps/web/src/components/lot-page/lot-media/side-by-side-view.tsx:50 Coin faces and book spreads Stays (IM20)

1:1 apps/art/src/components/artwork/art-artwork-mobile-gallery.client.tsx:89 lax art phone carousel Stays : the work is contained on the mat, never cropped

4:3 packages/marketing-ui/src/{marketing-feature-card, marketing-reveal-carousel, marketing-split-feature, product-doors/marketing-product-door, catalog-view/marketing-catalog-list}.tsx , packages/ui/src/lax/empty-state.tsx , apps/art/src/components/editorial/editorial-block-renderer.tsx:202 Feature and editorial pictures Stays : 4:3 is the feature ratio

3:2 apps/art/src/components/editorial/editorial-block-renderer.tsx:69 , apps/art/src/components/exhibition/art-exhibition-installation-views.tsx:19 , marketing-editorial-card.tsx:9 , apps/shop/src/app/home.css:410 Story and installation pictures Stays : 3:2 is the story ratio

21:9 apps/art/src/components/art-hub/art-hub-film.tsx:24 , apps/art/src/components/editorial/art-editorial-header.tsx:31 Film band, story header Stays

16:9 packages/marketing-ui/src/marketing-video-poster.tsx:30 , apps/web/src/components/marketing/sale-stream-preview.tsx:66 , sections/press/press-coverage-card-media.tsx:34 , sections/saleroom/hero/saleroom-hero-cover-media.tsx:14 Video and press Stays : film is 16:9

4:3 apps/web/src/features/saleroom/components/display/saleroom-display-board.tsx:140 , components/forms/catalog-media/catalog-media-card.tsx:62 Saleroom screen, upload form Stays : not a public card

1:1 apps/shop/src/app/edition-page.css:165 Edition page thumbnail Stays if the picture is contained; check that it is not a cover crop

1:1 lax art avatars and enquiry thumbnail ( art-followed-artist-list , art-artwork-artist-summary , art-enquiry-sheet.client ) Portraits, small thumbnails Stays

Height-set packages/marketing-ui/src/marketing-page-title.tsx (400/500px), packages/domain/src/cover-crop.ts ( COVER_BOXES ) Cover bands, Home cover Stays at the BX6 and Home heights (IM19); the 21:9 and 4:5 guides go in the cover editor

In all, 29 lines of code change across 16 rows, and one row needs a check. Four of the rows (6 lines) wait for a lax art Figma change. lax shop's CSS ratios are already 4:5 for cards ( catalogue.css , edition-card.css , commerce.css , home.css , product.css , state.css ).

## Alt text: the empty ones, by product

I searched for alt="" on main, leaving out tests and stories. "Read" means I opened the lines. "From role" means the verdict comes from the file's job and its neighbours, not a line-by-line read; PR 9 reads every one and adds the reason comment.

Product Count Where Verdict

lax bid public 46 Lot, sale, artist and department cards: catalog-lot-views (read), home-sale-row , home-artists , home-departments , home-upcoming-sales , home-alerts-panel , results-sale-row , catalog-archive-views , artist-directory-card , lot-more-from-rail ×2, press-coverage-card-media Correct: duplicate of the card's link (from role; one read)

Client workspace rows: bid-row , reoffer-offer-rows , reoffer-offer-view , payment-row-card , purchase-row , purchase-detail , collection-view , consignment-row , consignment-detail-parts , sold-and-payouts-view , watching-view ×2, pay-lots-panel Correct: the lot title is printed beside it (from role)

Thumbnail strips: lot-media-parts (read: the button is named "Image 2 of 5"), lot-room-strip (read), filmstrip , view-all-sheet Correct

No picture at all (the placeholder): gallery-hero:69 , home-selling-band ×3 (one read) Correct

Mood and choice tiles with their own labels: onboarding identity/page ×3, buyer-onboarding-shell , buyer-interests-form , auction-interests-settings-form ×2, saleroom-display-standby , day-gallery-overflow-tile , enquiry-upload-field , two opengraph-image drawings Correct (from role)

marketing/lot-quick-look/quick-look-dialog-sections.tsx:113 Check : if this is quick look's main picture, it takes the helper

lax bid staff 11 Previews in the cover editor, the media collection and the forms Out of scope; correct where a label sits beside them

lax shop 16 Cards and rails: shop-artist-card ×2, catalogue-list , category-card , home-artists ×2, home-collections , artists/(index)/page Correct (from role)

Basket, checkout and account rows: basket-added-panel , checkout-order-summary , shop-order-thumbnail , shop-edition-alert-list Correct: the title is printed beside it (from role)

Page thumbnails artwork-gallery.client ×2 (read: the buttons are named "Whole view" and "Detail view"); portraits beside names ( artwork-artist-summary , shop-gallery-team-band ) Correct

lax art 30 Cards and tiles: art-artwork-list , art-object-type-tiles , art-editorial-card , art-hub-feature-card , art-stories-index , art-search-browse-card , art-featured-artists , art-shop-editions , art-home-page ×2, art-followed-artist-list , art-exhibition-reveal (read), editorial-block-renderer ×2 (read) Correct

Bands behind text: art-artworks-landing-hero (read; the band is aria-hidden ), art-home-hero , art-editorial-header , art-hub/page , stories/[slug]/page , visit/(index)/page , for-artists-page , art-hub-film , art-hub-now-on , art-hub-spotlight-portrait Correct as decoration, once the credit line from BX2 names the work in text

Portraits beside names ( art-exhibition-artists , art-exhibition-specialist , art-gallery-team-band , art-artwork-artist-summary ); page thumbnails ( art-artwork-gallery.client:78 , read); enquiry sheet thumbnail Correct

lax account 1 work-thumbnail.client.tsx (read; its comment says the title is always printed beside it) Correct

Shared kits and email 9 card-link.tsx (the rule's documentation), lot-preview-strip ×2, marketing-header-search results, lax-avatar , marketing-sub-nav-anchor , marketing-product-door , ui/lax/file-attachment , email AlertDigestGroup:38 (read: the thumbnail sits beside the linked title) Correct

Falls back to empty 5 gallery-hero.tsx:97, 136 (dead code, removed by IM10); packages/marketing-ui/src/hang/marketing-hang.tsx:305 ; packages/marketing-ui/src/marketing-page-title.tsx:102 ; apps/art/src/components/editorial/editorial-block-renderer.tsx:74 Change : the hang and the cover use the helper; story pictures fall back to their caption, and the story editor asks for alt text

## Data check: sizes for "See it on a wall"

Thing Stored today Good enough?

lax art originals heightCm , widthCm , depthCm (numbers) in shop-commerce.ts , returned in PublicArtworkDetail Yes. lax art already uses them to shape its stage

lax shop editions The same numbers (the original's size), plus printSize as text, read by parseSheetSizeCm for framing Yes for the print size, through the existing parser (IM25)

lax bid lots lots.dimensions as free text; framed_width_cm and framed_height_cm (numbers, optional, both or neither) Only for framed lots. Unframed works need numeric fields (question 4)

Picture size and preview lax bid media_asset : width, height, preview (required). lax shop shop_media_asset : preview (optional; filled on upload) Yes. Main colour is missing (IM15)

Changes to approved decisions

Approved earlier This page Why

lax bid viewer backdrop is opaque black ( lightbox-styles.ts ) Opaque page colour (IM3) The 11 Dec E1 direction; still opaque, so nothing shows through

Lazy pictures fade over 200ms ( --lax-motion-enter ); with a preview, no fade Preview, then a 700ms fade on --lax-motion-media (IM14) The 11 Dec direction; the first screen is still never faded

Audit: an instant swap under reduced motion Keep MO15's 120ms fade on public products (IM17) MO15 was approved first, and opacity is not movement

Audit: covers 21:9 on desktop and 4:5 on phones Keep BX6 and the Home cover heights; the ratios become crop guides (IM19) BX6, approved the same day, fixes the heights

lax art's thumbnails (5:6), list view (4:3), category tiles and artist portrait (8:11), set in Figma Square, square, 1:1 and 4:5 The aspect table. Each needs the Figma file changed first (Art Figma decides screens)

lax art has no viewer (Figma) Viewer on lax art (IM12) Approved direction; Figma frame first

The 360ms morph is a page-change morph in lax bid only A new marked kind, viewer , shared by all three products (IM6) Needs its own rules and a view-transition CSS test

lax shop draws the original's size Draw the size the buyer receives (IM25) A print can differ from the original

Not changed: the hatched placeholder (approved 8 Dec) stays exactly as it is for missing and failed pictures, and Lenis is untouched.

## Open questions

Each question has a default. If you don't answer, the build uses the default.

Should the viewer show the price or bid state? Default: no. The viewer is for looking at the work; the page keeps the price and the bid bar, which slides away while the viewer is open (the E7 thumb lot page).

Should people be able to download pictures from the viewer? Default: no download button. Share stays on the page, where it is today.

How far can zoom go? Default: 3x the picture's own pixels, as lax bid allows today. Pictures under 2000px wide zoom less, so they never show blurred pixels.

Numeric sizes for lots: who owns height, width and depth? Default: catalogue editors enter them in centimetres in Bid admin, read as height × width × depth. Under the rule that Zoho CRM is master with one owner per field (19 Nov), the fields are added to the Zoho field map as Bid-owned. A one-off script proposes values from today's free text for staff to confirm, and never writes them silently. This is a separate small design before lax bid's wall view.

Show the sofa for very large works? Default: the sofa is hidden when the work is wider than 250cm or taller than 200cm; the figure stays.

Previews for pictures that LAX does not host (external lot pictures)? Default: the worker job that already measures them ( measure-external-pictures.ts ) also stores the preview and the main colour.

Who draws lax art's Figma frames for the viewer and the ratio changes? Default: we draft them in the lax art Figma file from this page, and the owner approves them before PR 8.

Should the saleroom display screen and the staff cover editor use the viewer? Default: no. They are tools, not viewers of a work.

Pictures in emails (E5) and the collection wall in lax account (E8)? Default: each gets its own design page. Only the data fields added here (IM16) are shared.

## PR plan

Small PRs in dependency order. Every UI PR is shot at 1440 and 375, in light and dark, in every state, inside the real product shell. Each PR marked "touches Home" puts the route budget output for Home (limit 400.7 KB) in its body.

PR What Depends on Home ratchet Screenshot and proof

1 Kit viewer @auction/marketing-ui/artwork-viewer : stage, pure zoom maths, chrome, caption, strip, image and video slides, lazy wrapper and preload. Kit Dialog gains placement="full" . A test that the main index never exports it. none No (new path, nothing imports it yet) Unit tests for the zoom maths; component tests for keys, focus and announcements; Playwright touch emulation for pinch, double-tap, swipe and pan; axe. Shots come from PR 6's lot page

2 Shared motion Page-change helper moves to marketing-ui/motion ; new viewer transition kind in marketing-header.css ; view-transition CSS spec extended. none Yes (import path change) Home, sale and lot budgets unchanged; frame strip of the open morph at 0, 180 and 360ms; reduced motion: no transition starts

3 Blur-up layer MediaImage (all three variants) draws the preview layer; image-fade.css 700ms for lazy pictures; hover-press.css combined rule; plate colour support. none Yes (CSS and markup) Three-frame strip on a throttled network, light and dark; reduced motion; Lighthouse LCP on Home and the lot page unchanged; the first-screen picture is shown not fading

4 Main colour dominant_hex on media_asset and shop_media_asset (migrations with rollback); worker fills on upload; backfill job. none No Worker tests; backfill dry-run counts on test

5 Data path lax bid cards pass the preview; lax shop and lax art summaries gain optional imageBlurDataUrl and imagePlate ; the cover fallback fills them; artwork view models keep them; LaxPortfolioItemV1 gains optional fields, which lax bid and lax shop fill. 3, 4 Yes (Home's cards get one more server prop; no JS) Card grids loading on a throttled network in each product; contract tests both ways (old sender, new reader)

6 lax bid moves Lot page, quick look and sale-day gallery use the viewer; the library is removed; the dead old gallery is deleted (IM10); "View larger" opens with the morph. 1, 2 Yes (quick look chunk) Viewer at 1440 and 375, light and dark, for a painting, a watch, a book spread, a car, a one-picture lot and a video; the error and offline states; lot page and quick look budgets go down

7 lax shop moves The viewer replaces ArtworkImageViewer ; the page stage is unchanged apart from the "View larger" button. 1, 2 No (lax shop routes) Edition page and viewer at both sizes and themes, framed preview on and off, zoomed, keyboard pan

8 lax art gets a viewer After the Figma frame: a desktop "View larger" button and a stage click, a tap on the phone carousel, and the ratio changes marked Figma. 1, 2, Figma No Side by side with the Figma frame; artwork page and viewer at both sizes and themes

9 Alt helper and lint artworkAlt() in domain; used in every artwork, lot and edition view model; the 5 fallbacks fixed; reason comments on the correct empties; lint:artwork-alt . none No (server strings only) Helper tests (missing year, no artist, staff alt wins); axe on a lot page, an edition page and an artwork page; lint test file

10 See it on a wall wallScene() and WallScene move to the kit with the sofa; the viewer's wall button; lax shop draws the print size; lax art turns it on. 1, 7, 8 No Small, medium, large (no sofa) and framed works at both sizes and themes; screen-reader text

11 Aspect table docs/DESIGN_SYSTEM.md table and the non-Figma "change" rows. none (Figma rows ride on PR 8) Yes (Home skeleton) Before and after of each changed card and skeleton; Home budget

Order: 1, 2, 3, 4 and 9 can start in parallel → 5 → 6 and 7 → 8 → 10. 11 can go any time. lax bid's wall view follows after question 4's small design. Not covered here: pictures in emails (E5), the collection wall (E8) and the thumb lot page (E7); each gets its own page.

Limits of this review: it was written with no browser, no dev server and no database access, as asked. The "before" pictures are drawings made from the code. The mockups are SVG drawings that were checked as valid XML but not viewed in a browser, and this page was not render-checked in Chromium. The empty-alt verdicts are partly inferred from each file's role, and are marked as such. The size check reads the schemas, not row counts: how many lots have a usable size is unknown.
