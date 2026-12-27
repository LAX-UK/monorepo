# Enquiry reply composer: status messages do not move the page

Bid admin's reply composer drawn by the real component with sample data (made-up names).
Regenerate: `LAX_SHOTS_CHROMIUM=<chromium> node scripts/dev/enquiry-reply-no-jump-shots.mjs --label before|after`
(`before` needs the composer from before this change).

Files are `<scene>-<before|after>-<width>-<theme>.png`; scenes are `empty`, `saved` ("Draft saved")
and `writing` ("Priya is writing a reply ..."), at 1440 and 375, light and dark.

Measured offset of the text box and the "To" block against the empty scene (px):

```
before 1440 light saved: text box offset 0px, To block offset 3px
before 1440 light writing: text box offset 0px, To block offset 0px
before 375 light saved: text box offset 0px, To block offset 20px
before 375 light writing: text box offset 22px, To block offset 22px
before 1440 dark saved: text box offset 0px, To block offset 3px
before 1440 dark writing: text box offset 0px, To block offset 0px
before 375 dark saved: text box offset 0px, To block offset 20px
before 375 dark writing: text box offset 22px, To block offset 22px
after 1440 light saved: text box offset 0px, To block offset 0px
after 1440 light writing: text box offset 0px, To block offset 0px
after 375 light saved: text box offset 0px, To block offset 0px
after 375 light writing: text box offset 0px, To block offset 0px
after 1440 dark saved: text box offset 0px, To block offset 0px
after 1440 dark writing: text box offset 0px, To block offset 0px
after 375 dark saved: text box offset 0px, To block offset 0px
after 375 dark writing: text box offset 0px, To block offset 0px
```
