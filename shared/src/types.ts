export type TileFace = string; // e.g. "A", "B", "QU"

export type Board4x4 = TileFace[]; // length 16, row-major

export type GamePhase = "lobby" | "inRound" | "results";

export type Player = {
  id: string;
  name: string;
};

export type SessionScoreRow = {
  playerId: string;
  name: string;
  totalPoints: number;
};

export type PublicGameState = {
  phase: GamePhase;
  players: Player[];
  /** First player to join in this server session; controls round start + score reset. */
  vipPlayerId: string | null;
  /** Cumulative unique-word points across rounds until reset. */
  sessionScoreboard: SessionScoreRow[];
  board: Board4x4 | null;
  roundEndsAt: number | null; // epoch ms
};

