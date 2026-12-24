# Motion: lot page feedback (screenshots and measurements)

Real components (the price block, the closing-time fact, the bid dialog, `CountdownFadeSlot`, `useLotFeedback`) bundled into one bare page with the production build's CSS, driven in Chromium. There is no backend here, so the page's own live connection is absent (its "reconnecting" notice arrives after about 3 seconds and is not part of this change; the CLS run stays inside that window). The time row reads "Ended" because the fixture's clock is fixed.

- `lot-page/`: the price block at 1440 light and 375 dark: at rest, a new high bid from someone else (0ms, 360ms and end of the fade, paused by seeking the animation), and a late bid moving the close (0ms).
- `bid-dialog/`: confirm, sending, and the placed state fading in (0ms, 100ms, end).
- `reduced-motion/`: the same new bid under the OS setting and under Bid's in-app switch: no tint (animation `none`).
- `recordings/`: video of a bid and of two new bids at 4x CPU throttle.
- `measurements.json`: block size at rest, during and after the tint (unchanged); the bid tint never set for the viewer's own bid; CLS 0 over three bids and two extensions at 4x CPU; the countdown slot's width goes straight from 53.1px to 133.7px with no frame between, opacity is the only transition (0.2s) and CLS is 0; the confirm press's interaction time at 4x CPU, base against head (median of 21: 80ms and 80ms).

Not covered: the lot card tint (not built; see the PR).
