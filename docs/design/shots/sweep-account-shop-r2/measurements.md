# Measurements: PR #2155 sweep-account-shop (before = origin/main, after = head 6c4060fd)

Measured with Playwright on dev fixture pages (CSS px, bounding boxes).

## Change-framing sheet (dialog size, WxH)

| viewport/theme | before | after |
|---|---|---|
| 1440-light | 384x900 | 352x900 |
| 1440-dark | 384x900 | 352x900 |
| 375-light | 281x812 | 319x812 |
| 375-dark | 281x812 | 319x812 |

## Header account-status tooltip (WxH of tooltip box)

| viewport/theme | before | after |
|---|---|---|
| 1440-light | 320x80 | 320x72 |
| 1440-dark | 320x80 | 320x72 |
| 375-light | 320x80 | 320x72 |
| 375-dark | 320x80 | 320x72 |

Before: max-w-xs (320px), shown above the button. After: lax Tooltip, multiline, side=bottom, 320px box in the capture.

## Account skeleton element sizes (WxH)

### list 1440-light

before: crumb:160x12; title:88x32; rows:1072x325; row:1070x80; thumb:48x48; text:320x16; pill:96x24; row:1070x81

after: crumb:160x12; title:88x32; rows:1072x325; row:1070x80; thumb:48x48; text:320x16; pill:96x24; row:1070x81

### detail 1440-light

before: crumb:160x12; title:88x32; row:646x56; dot:24x24; text:320x16; row:646x57; dot:24x24; text:320x16

after: crumb:160x12; title:88x32; row:646x56; dot:24x24; text:320x16; row:646x57; dot:24x24; text:320x16

### list 375-light

before: crumb:160x12; title:88x32; rows:343x325; row:341x80; thumb:48x48; text:133x16; pill:96x24; row:341x81

after: crumb:160x12; title:88x32; rows:343x325; row:341x80; thumb:48x48; text:133x16; pill:96x24; row:341x81

### detail 375-light

before: crumb:160x12; title:88x32; row:309x56; dot:24x24; text:237x16; row:309x57; dot:24x24; text:237x16

after: crumb:160x12; title:88x32; row:309x56; dot:24x24; text:237x16; row:309x57; dot:24x24; text:237x16
