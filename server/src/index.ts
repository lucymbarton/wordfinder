import http from "node:http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, PlayerRoundSummary } from "shared";
import { rollBoard4x4 } from "./game/boggleDice.js";
import { createInitialState, toPublicState } from "./game/state.js";
import { validateWordOnBoard } from "./game/validateWordOnBoard.js";
import { loadDictionary, isValidDictionaryWord } from "./game/dictionary.js";

const PORT = Number(process.env.PORT ?? 8787);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

function isAllowedDevOrigin(origin: string | undefined) {
  if (!origin) return false;
  if (origin === CLIENT_ORIGIN) return true;
  // Allow LAN dev (phone on same Wi‑Fi): http://192.168.x.x:5173 / http://10.x.x.x:5173
  return /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(
    origin
  );
}
const ROUND_MS = 60 * 1000;
const ROUND_END_SLACK_MS = 50;

const app = express();
app.use(
  cors({
    origin: (origin, cb) => cb(null, isAllowedDevOrigin(origin)),
    credentials: true
  })
);
app.get("/health", (_req, res) => res.json({ ok: true }));

const httpServer = http.createServer(app);

const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: (origin, cb) => cb(null, isAllowedDevOrigin(origin)),
    credentials: true
  }
});

const state = createInitialState();

loadDictionary();

function broadcastState() {
  io.emit("state", toPublicState(state));
}

function emitMyWords(socketId: string) {
  const set = state.wordsByPlayer.get(socketId) ?? new Set<string>();
  io.to(socketId).emit("myWords", { words: [...set.values()].sort() });
}

function pushAttempt(socketId: string, attempt: import("shared").RoundAttempt) {
  const arr = state.attemptsByPlayer.get(socketId) ?? [];
  arr.push(attempt);
  state.attemptsByPlayer.set(socketId, arr);
}

function canStartRound() {
  return state.phase !== "inRound";
}

function scoreWordClassic(word: string) {
  const len = word.length;
  if (len <= 2) return 0;
  if (len <= 4) return 1;
  if (len === 5) return 2;
  if (len === 6) return 3;
  if (len === 7) return 5;
  return 11;
}

function computeUniqueScores() {
  const counts = new Map<string, number>();
  for (const set of state.wordsByPlayer.values()) {
    for (const w of set.values()) counts.set(w, (counts.get(w) ?? 0) + 1);
  }

  const scores: { playerId: string; name: string; score: number }[] = [];
  for (const [playerId, player] of state.players.entries()) {
    const set = state.wordsByPlayer.get(playerId) ?? new Set<string>();
    let score = 0;
    for (const w of set.values()) {
      if ((counts.get(w) ?? 0) === 1) score += scoreWordClassic(w);
    }
    scores.push({ playerId, name: player.name, score });
  }
  scores.sort((a, b) => b.score - a.score);
  return scores;
}

function computeRoundSummaries(): PlayerRoundSummary[] {
  const counts = new Map<string, number>();
  for (const set of state.wordsByPlayer.values()) {
    for (const w of set.values()) counts.set(w, (counts.get(w) ?? 0) + 1);
  }

  const summaries: PlayerRoundSummary[] = [];

  for (const [playerId, player] of state.players.entries()) {
    const accepted = [...(state.wordsByPlayer.get(playerId) ?? new Set<string>())].sort();
    const words = accepted.map((w) => {
      const uniqueAcrossPlayers = (counts.get(w) ?? 0) === 1;
      const base = scoreWordClassic(w);
      const points = uniqueAcrossPlayers ? base : 0;
      return { word: w, points, countsForScore: uniqueAcrossPlayers };
    });

    const totalScore = words.reduce((sum, x) => sum + x.points, 0);

    const invalidMap = new Map<string, import("shared").RoundAttemptReason>();
    for (const a of state.attemptsByPlayer.get(playerId) ?? []) {
      if (a.accepted) continue;
      if (!a.reason) continue;
      if (a.reason === "duplicate") continue;
      invalidMap.set(a.word, a.reason);
    }

    const invalid = [...invalidMap.entries()].map(([word, reason]) => ({ word, reason }));
    invalid.sort((a, b) => a.word.localeCompare(b.word));

    summaries.push({ playerId, name: player.name, totalScore, words, invalid });
  }

  summaries.sort((a, b) => b.totalScore - a.totalScore);
  return summaries;
}

function normalizeName(name: string) {
  return name.trim().toLowerCase();
}

function applyRoundScoresToSession(roundScores: { playerId: string; name: string; score: number }[]) {
  for (const row of roundScores) {
    const key = normalizeName(row.name);
    const prev = state.sessionScoreByName.get(key) ?? 0;
    state.sessionScoreByName.set(key, prev + row.score);
  }
}

function promoteVipIfNeeded() {
  if (state.vipPlayerId && state.players.has(state.vipPlayerId)) return;

  state.joinOrder = state.joinOrder.filter((id) => state.players.has(id));
  const next = state.joinOrder.find((id) => state.players.has(id));
  state.vipPlayerId = next ?? null;
}

function resetSessionScoresInternal() {
  state.sessionScoreByName.clear();
}

function startRound() {
  state.phase = "inRound";
  state.board = rollBoard4x4();
  state.roundEndsAt = Date.now() + ROUND_MS;

  // clear submitted words for the new round (practice-friendly)
  for (const set of state.wordsByPlayer.values()) set.clear();
  state.attemptsByPlayer.clear();

  broadcastState();
  for (const playerId of state.players.keys()) emitMyWords(playerId);

  const endsAt = state.roundEndsAt;
  setTimeout(() => {
    if (state.phase !== "inRound") return;
    if (state.roundEndsAt !== endsAt) return;
    state.phase = "results";
    const scores = computeUniqueScores();
    // Solo practice: keep scores per round only (no cumulative session total).
    if (state.players.size > 1) applyRoundScoresToSession(scores);
    broadcastState();
    const summaries = computeRoundSummaries();
    io.emit("roundSummary", { scores, summaries });
  }, ROUND_MS + ROUND_END_SLACK_MS);
}

io.on("connection", (socket) => {
  socket.emit("state", toPublicState(state));
  emitMyWords(socket.id);

  socket.on("join", ({ name }) => {
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) {
      socket.emit("toast", { kind: "error", message: "Name required." });
      return;
    }
    const isNewConnection = !state.players.has(socket.id);
    const prev = state.players.get(socket.id);
    const prevNameKey = prev ? normalizeName(prev.name) : null;
    const nextNameKey = normalizeName(trimmed);

    state.players.set(socket.id, { id: socket.id, name: trimmed });

    if (isNewConnection) {
      state.joinOrder.push(socket.id);
      if (!state.wordsByPlayer.has(socket.id)) state.wordsByPlayer.set(socket.id, new Set());
      if (!state.attemptsByPlayer.has(socket.id)) state.attemptsByPlayer.set(socket.id, []);
      if (!state.vipPlayerId) state.vipPlayerId = socket.id;
    } else if (prevNameKey && prevNameKey !== nextNameKey) {
      const prevScore = state.sessionScoreByName.get(prevNameKey) ?? 0;
      state.sessionScoreByName.delete(prevNameKey);
      const merged = (state.sessionScoreByName.get(nextNameKey) ?? 0) + prevScore;
      state.sessionScoreByName.set(nextNameKey, merged);
    }

    if (!state.sessionScoreByName.has(nextNameKey)) state.sessionScoreByName.set(nextNameKey, 0);

    promoteVipIfNeeded();
    broadcastState();
    emitMyWords(socket.id);
  });

  socket.on("startRound", () => {
    if (!canStartRound()) return;
    if (!state.players.has(socket.id)) {
      socket.emit("toast", { kind: "error", message: "Join first to start a round." });
      return;
    }
    if (!state.vipPlayerId || socket.id !== state.vipPlayerId) {
      socket.emit("toast", { kind: "error", message: "Only the VIP can start a round." });
      return;
    }
    startRound();
  });

  socket.on("resetSessionScores", () => {
    if (!state.players.has(socket.id)) {
      socket.emit("toast", { kind: "error", message: "Join first." });
      return;
    }
    if (!state.vipPlayerId || socket.id !== state.vipPlayerId) {
      socket.emit("toast", { kind: "error", message: "Only the VIP can reset session scores." });
      return;
    }
    resetSessionScoresInternal();
    broadcastState();
    socket.emit("toast", { kind: "info", message: "Session scores reset." });
  });

  socket.on("submitWord", ({ word }) => {
    if (!state.players.has(socket.id)) {
      socket.emit("toast", { kind: "error", message: "Join first to submit words." });
      return;
    }
    const raw = word.trim();
    const w = raw.toUpperCase().replace(/[^A-Z]/g, "");
    if (!raw || !w) {
      pushAttempt(socket.id, { word: "", accepted: false, reason: "bad_input" });
      socket.emit("toast", { kind: "error", message: "Empty word." });
      return;
    }
    if (state.phase !== "inRound") {
      socket.emit("toast", { kind: "error", message: "Round not running." });
      return;
    }
    if (w.length < 3) {
      pushAttempt(socket.id, { word: w, accepted: false, reason: "too_short" });
      socket.emit("toast", { kind: "error", message: "Too short (min 3)." });
      return;
    }
    if (!isValidDictionaryWord(w)) {
      pushAttempt(socket.id, { word: w, accepted: false, reason: "not_dictionary" });
      socket.emit("toast", { kind: "error", message: `Not in dictionary: ${w}` });
      return;
    }
    if (!state.board) {
      socket.emit("toast", { kind: "error", message: "No board active." });
      return;
    }
    if (!validateWordOnBoard(state.board, w)) {
      pushAttempt(socket.id, { word: w, accepted: false, reason: "not_on_board" });
      socket.emit("toast", { kind: "error", message: `Not on board: ${w}` });
      return;
    }

    const set = state.wordsByPlayer.get(socket.id) ?? new Set<string>();
    const before = set.size;
    set.add(w);
    state.wordsByPlayer.set(socket.id, set);
    emitMyWords(socket.id);
    if (set.size === before) {
      pushAttempt(socket.id, { word: w, accepted: false, reason: "duplicate" });
      socket.emit("toast", { kind: "info", message: `Already have: ${w}` });
    } else {
      pushAttempt(socket.id, { word: w, accepted: true });
    }
  });

  socket.on("disconnect", () => {
    state.players.delete(socket.id);
    state.wordsByPlayer.delete(socket.id);
    state.attemptsByPlayer.delete(socket.id);
    state.joinOrder = state.joinOrder.filter((id) => id !== socket.id);
    promoteVipIfNeeded();
    broadcastState();
  });
});

httpServer.listen(PORT, "0.0.0.0", () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://0.0.0.0:${PORT}`);
});

