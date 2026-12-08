// Public API of the race feature (§11). Pages import from here, not from the files inside.
export { RoomView } from './RoomView';
export type { RoomViewProps } from './RoomView';
export { raceStore, selectPhase, selectRace, useRaceStore } from './raceStore';
export type { InRoomState, RaceClientState, RaceStoreState } from './raceStore';
export { JoinError } from './JoinError';
export { NicknamePrompt } from './NicknamePrompt';
