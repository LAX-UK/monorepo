# Selling on the kit: screenshots

Real pages, before (`origin/main`) and after (this branch), captured with
`node scripts/real-page-shots.mjs --compare origin/main` against a local stack seeded with `db:seed`.
Files are named `<before|after>-<screen>-<width>-<theme>.png`, at 1440 and 375, light and dark.
Fixture data only.

| Screen | What it shows |
| --- | --- |
| `consignment` | A consignment under review with a proposed agreement (the agreement panel with its accept checkbox). |
| `consignment-messages` | The same consignment's Messages tab: a thread with one message from the account and one from LAX (the message bubbles). |

The export confirmation sheet (staff, lots list) was shot too (byte-identical) but its code is
not in this PR any more (see the PR's "Left out, and why"), so those shots are not kept.

Fixture set-up: two consignments in the seeded buyer's personal account (`5e110000-0000-4000-8000-00000000000{1,2}`:
a complete draft, and one under review with a proposed agreement and two messages), inserted by SQL;
their picture is a remote placeholder URL that the sandbox cannot load, so it shows as the empty
picture frame in both before and after. The message thread was reset to unread before the overview
was shot, so the "Messages" badge reads the same on both sides.

## What differs, before to after

**Nothing.** All 8 pairs are pixel-identical (compared with a pixel diff of each pair, not by eye).
The changes in this PR are meant to be invisible: the agreement checkbox label with the same text styles, the 4 px bubble corner
written as the 4 px badge radius token (the auto-bid preset formatting has no screen of its own; it is covered by a test).

## `not-kept/`: an attempt that was reverted

The wizard's progress, step list and context strip were first moved onto `StepperProgress`, `Stepper`
and `StepperContext`. The shots in `not-kept/` (`details` and `steps-list`, before and after) show why
that was reverted to `main`:

- the phone step list changes from a bordered chip list with a pill close button to a numbered
  stepper in a sheet with a plain close button, and the sheet is taller (`steps-list`, 375);
- the step line text goes from 12 px to 13 px and the whole progress row is 8 px shorter (the list
  button is smaller than the old 44 px one) so everything under it moves up (`details`);
- the context strip's text goes from 14 px to 13 px.

None of that is a token snap, so those controls stay as on `main` (see the PR's "Left out, and why").
The `details` and `steps-list` shots are viewport/full-page captures of the wizard at "Details" and with
the steps sheet open; they are kept only as evidence for the decision. The other wizard steps, the
upload drop areas and the category picker are unchanged files, so they have no after shots.
