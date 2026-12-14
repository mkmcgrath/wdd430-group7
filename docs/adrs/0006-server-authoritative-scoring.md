# 0006. Server-authoritative race scoring and plausibility checks

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-A-3, T-A-5, T-B-5, T-B-6
- **SRS:** §7.2, §7.3, §7.4, §12.3

## Context

In a duel, two browsers each claim how far they've typed. Anything the client computes can be
edited in DevTools or sent by a script, and results are saved to a public race page and a stats
history. Clocks also differ between machines, so "who finished first" can't be decided by each
client's own timer. On the other hand, typing must feel instant: we can't wait for a server round
trip on every keystroke.

## Options considered

1. **Server is the authority; the client only reports raw progress:** the server timestamps
   finishes on its own clock, validates every update, computes WPM, accuracy and placement with
   the shared formulas, and broadcasts the truth. The client still renders its own keystrokes
   instantly. More server logic.
2. **Trust the client's numbers:** simplest, but any player can post a 400 WPM win, and the two
   clients can disagree on who won.
3. **Full anti-cheat (keystroke timing analysis, replay verification):** far beyond MVP scope.

## Decision

Option 1, with honest limits.

- **Duels:** the client sends `{ position, totalKeystrokes, errorKeystrokes }` at most every
  150 ms. The server Zod-parses it and accepts it only if the room is racing, the player hasn't
  finished, `0 ≤ position ≤ charCount`, the keystroke counters never decrease, and
  `wpm(position, now − startedAt + 1000 ms) ≤ 250` (the 1 s absorbs latency). Rejected updates are
  ignored and logged; 5+ failures flag the player in logs. Reaching the end marks `FINISHED` at
  the server's time. Final WPM uses server timestamps; placement follows §7.4. The server also
  records the WPM samples for the chart.
- **Solo practice** runs in the browser, so the server can't time it. `POST /practice-results`
  takes raw values (`durationMs`, keystroke counts, samples), loads the passage, rejects too few
  keystrokes or WPM over the plausibility cap, and computes WPM and accuracy itself.
- The live WPM the client shows while typing is cosmetic; the server's numbers are what's shown
  in results and saved.

## Consequences

- Both players always see the same placement, and saved results can't exceed human limits.
- Clock skew doesn't matter for scoring; the client uses `serverNow` only to sync the countdown.
- A determined cheater can still script plausible typing under 250 WPM, and solo durations are
  self-reported. Acceptable for a casual game; flagging is logged so we could act later.
- The validation lives in pure, unit-tested code (`roomMachine.ts`, `progress.ts`), and the
  formulas are shared with the client (ADR 0001), so the client's live number and the server's
  final one agree in normal play.
