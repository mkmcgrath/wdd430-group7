# 0013. "Must-fix" word-at-a-time typing model

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-A-1, T-A-2
- **SRS:** §7.1, §7.2, FR-RACE-3

## Context

Every typing game must decide what happens on a mistake, and that choice drives the scoring, the
progress the server validates and the accessibility of the input. Position has to be a single
number the server can check (ADR 0006): "how many characters of the passage are correct so far".
The input must work with screen readers, mobile keyboards and IME, and pasting must not win races.

## Options considered

1. **Word at a time, errors must be fixed (TypeRacer style):** a normal labelled `<input>` holds
   only the current word; progress is the correct prefix; a mistake blocks progress until it is
   backspaced. Position is always exact, so the server check is simple.
2. **Free-flow (Monkeytype style), errors allowed to stand:** faster-feeling, but position no
   longer equals correct characters, so WPM needs "net vs gross" rules and the server can't verify
   progress against the passage.
3. **Hidden input capturing keydown events over the whole passage:** full control of rendering,
   but poor for screen readers and mobile keyboards, and IME breaks.

## Decision

Option 1, as a pure reducer (`typingReducer`) wrapped by `useTypingEngine`:

- The input holds the current word. **Position** = start of the current word + length of the
  longest correct prefix of the input.
- A mismatch puts the word in an error state (red **and** underlined, `aria-invalid="true"`). Up to
  10 extra characters are accepted past the first error; more are ignored. The player must
  backspace to fix it; committed words can't be edited.
- **Space** commits the word only when it is exactly right; otherwise it counts as a typed
  (wrong) character. The last word finishes the passage as soon as it matches, without a space.
- Every inserted character counts towards `totalKeystrokes`; wrong ones (or any typed while an
  earlier error stands) also count towards `errorKeystrokes`. WPM uses correct characters / 5;
  accuracy = (total − errors) / total.
- Paste and drop are blocked; autocorrect, autocapitalise and spellcheck are off; IME input is
  handled after `compositionend`.

## Consequences

- Progress is one monotonic-ish integer (it can go down on backspace) that the server can bound
  and plausibility-check; the finish condition is simply `position === charCount`.
- A standard labelled input works with assistive tech and mobile keyboards.
- Mistakes cost time rather than being hidden in a separate "net WPM", which is easy to explain.
- Players used to free-flow typing tests may find "must fix" stricter. That's the game's style.
- The reducer is pure and has no DOM, so it's covered by fast unit tests.
