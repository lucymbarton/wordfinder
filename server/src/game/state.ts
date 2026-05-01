import type { Board4x4, PublicGameState, RoundAttempt } from "shared";

export type InternalPlayer = {
  id: string;
  name: string;
};

export type GameState = {
  phase: PublicGameState["phase"];
  players: Map<string, InternalPlayer>;
  joinOrder: string[];
  vipPlayerId: string | null;
  /** Cumulative session totals keyed by normalized display name (stable across refresh/reconnect). */
  sessionScoreByName: Map<string, number>;
  wordsByPlayer: Map<string, Set<string>>;
  attemptsByPlayer: Map<string, RoundAttempt[]>;
  board: Board4x4 | null;
  roundEndsAt: number | null;
};

export function createInitialState(): GameState {
  return {
    phase: "lobby",
    players: new Map(),
    joinOrder: [],
    vipPlayerId: null,
    sessionScoreByName: new Map(),
    wordsByPlayer: new Map(),
    attemptsByPlayer: new Map(),
    board: null,
    roundEndsAt: null
  };
}

function normalizeName(name: string) {
  return name.trim().toLowerCase();
}

export function toPublicState(state: GameState): PublicGameState {
  const sessionScoreboard = [...state.players.values()]
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      totalPoints: state.sessionScoreByName.get(normalizeName(p.name)) ?? 0
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || a.name.localeCompare(b.name));

  return {
    phase: state.phase,
    players: [...state.players.values()].map((p) => ({ id: p.id, name: p.name })),
    vipPlayerId: state.vipPlayerId,
    sessionScoreboard,
    board: state.board,
    roundEndsAt: state.roundEndsAt
  };
}

