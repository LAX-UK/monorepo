# Motion PR 7: resting screenshots

`before/` is origin/main (base build), `after/` is the PR head, both `next start` of the production build against a seeded local stack, 1440 and 375, light and dark, reduced motion emulated so nothing is mid-transition. All 40 pairs have equal sha256 (`before-sha256.json`, `after-sha256.json`; a second run of each build is equal except `faq-1440-*`, which changes between runs of the same build).

`component-harness/` covers two signed-in components that need the auth stack (Home role guide, submission review panel): old and new markup rendered with the PR's compiled CSS, sha256 equal in all eight pairs.

`after-disclosures/` shows the converted disclosures open at 375, light and dark, after the review fixes (they now draw through the kit `Disclosure`): how-to-sell (the six wizard steps and the photo hints, first of each group open), sale terms, and the Home role guide. Rendered from the PR head's components (server render) with its compiled CSS, reduced motion emulated.

`after-type/` is the role guide and the sale terms, open at 375, light and dark, from the PR head after the type fix-up (f1c28159): the kit `Disclosure` with the caller's old font family and weight restored. `after-type/origin-main-open/` is the same two components from origin/main (Radix `Collapsible`, opened), rendered the same way (server render, the PR's compiled CSS, reduced motion). Each pair is pixel-identical (`PIL.ImageChops.difference(...).getbbox()` is `None`), and the computed font-family, weight, size, colour, padding and height of the trigger are equal.
