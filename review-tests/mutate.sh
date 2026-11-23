#!/usr/bin/env bash
# Mutation check of packages/marketing-ui/src/lax-logo-colour.test.ts. Run from packages/marketing-ui.
F=src/marketing-header.css
ORIG=/tmp/claude-0/-home-user-monorepo/a7f2186c-50a9-500e-a4de-ff71b27414bd/scratchpad/r1627/mh.orig.css
cp "$F" "$ORIG"
run() { echo "== $1"; npx vitest run src/lax-logo-colour.test.ts 2>&1 | grep -E "Tests "; cp "$ORIG" "$F"; }

sed -i 's/color: var(--brand-light-cream);/color: var(--color-on-surface);/' "$F"
run "M1 dark rule back to --color-on-surface (expect FAIL)"

perl -0pi -e 's/\[data-header-tone="on-dark"\] \.lax-logo,\nhtml\.dark \[data-header-tone="on-dark"\] \.lax-logo \{\n  color: var\(--color-hero-foreground\);\n\}//' "$F"
grep -c 'on-dark"\] .lax-logo' "$F"
run "M2 over-hero rule deleted (logo would be cream/obsidian on a photo)"

printf '\n.dark .lax-logo { color: var(--lax-fg); }\n' >> "$F"
run "M3 later .dark .lax-logo override to --lax-fg"

printf '\nhtml.dark .site-header .lax-logo { color: currentColor; }\n' >> "$F"
run "M4 more specific dark rule painting currentColor"

sed -i 's/color: var(--brand-light-cream);/color: var(--brand-light-cream); color: var(--color-on-surface);/' "$F"
run "M5 second colour declaration in the same dark rule"
