# 0008. Zustand + TanStack Query for client state

- **Status:** Accepted
- **Date:** 2026-11-21 (agreed in the SRS v1.0 baseline; written up 2026-12-14)
- **Task:** T-F-5, T-A-7
- **SRS:** §8.2, §15.2

## Context

The client has two very different kinds of state. **Server data** (current user, passages, saved
races, history, stats) needs caching, loading and error states, refetching and invalidation after
login or logout. **Race state** is pushed over the socket (`room:state`, `race:progress`), changes
several times a second, and has a strict lifecycle (connecting → in room → lobby → countdown →
racing → results). Typing itself changes on every keystroke and must not re-render the whole app.
"Complex state management" is also one of our claimed advanced features.

## Options considered

1. **TanStack Query for server data + Zustand for the race store:** each tool does one job well.
   Zustand is tiny, needs no provider, and components subscribe to just the slice they use.
2. **Redux Toolkit (+ RTK Query):** one tool for both, but more boilerplate, and socket-pushed
   state fits awkwardly into RTK Query's request/response model.
3. **XState for the race lifecycle:** explicit statecharts, but the authoritative state machine
   already lives on the server (ADR 0006/0007); a second machine on the client would duplicate it
   and could disagree.
4. **React context + `useReducer` only:** no dependencies, but context re-renders every consumer
   on each progress update.

## Decision

Option 1.

- **TanStack Query** for all REST data, through a typed `apiClient()` that Zod-parses responses.
  Query keys live in `lib/queryKeys.ts`; login/logout invalidate the user-specific queries.
- **Zustand `raceStore`** holds a discriminated union on `status` (`idle` | `connecting` |
  `joinError` | `inRoom`), and inside `inRoom` the server's `RoomSnapshot`, itself a union on
  `phase`. The client never advances the phase on its own; it only renders what the server sends.
  Components read through typed selectors.
- **Typing state** stays local to the race and practice views (`useTypingEngine`, a pure reducer).
- **Stats filters** live in the URL, so a filtered view can be shared and survives a reload.

## Consequences

- TypeScript narrows on `status` and `phase`, so a component can't read `passage` in a phase that
  doesn't have one.
- A keystroke re-renders only the typing view; an opponent's progress update re-renders only the
  components subscribed to it.
- Two state libraries to learn instead of one, but each is small and the boundary is simple:
  "came from REST → Query, came from the socket → Zustand".
