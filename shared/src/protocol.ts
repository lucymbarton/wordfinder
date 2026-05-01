import type { PublicGameState } from "./types.js";

export type RoundAttemptReason =
  | "too_short"
  | "not_dictionary"
  | "not_on_board"
  | "duplicate"
  | "bad_input";

export type RoundAttempt = {
  word: string;
  accepted: boolean;
  reason?: RoundAttemptReason;
};

export type RoundWordScore = {
  word: string;
  points: number;
  countsForScore: boolean;
};

export type PlayerRoundSummary = {
  playerId: string;
  name: string;
  totalScore: number;
  words: RoundWordScore[];
  invalid: { word: string; reason: RoundAttemptReason }[];
};

export type ClientToServerEvents = {
  join: (payload: { name: string }) => void;
  startRound: () => void;
  resetSessionScores: () => void;
  submitWord: (payload: { word: string }) => void;
};

export type ServerToClientEvents = {
  state: (state: PublicGameState) => void;
  myWords: (payload: { words: string[] }) => void;
  roundSummary: (payload: {
    scores: { playerId: string; name: string; score: number }[];
    summaries: PlayerRoundSummary[];
  }) => void;
  toast: (payload: { kind: "info" | "error"; message: string }) => void;
};

