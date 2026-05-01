import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PlayerRoundSummary, PublicGameState, RoundAttemptReason, TileFace } from "shared";
import { getSocket } from "./state/socket";
import "./App.css";

function bestKey(name: string) {
  return `boggle:soloBest:${name}`;
}

function formatInvalidReason(reason: RoundAttemptReason) {
  switch (reason) {
    case "too_short":
      return "Too short";
    case "not_dictionary":
      return "Not in dictionary";
    case "not_on_board":
      return "Not on board";
    case "duplicate":
      return "Duplicate";
    case "bad_input":
      return "Invalid input";
    default:
      return "Invalid";
  }
}

function tileToWordFragment(face: TileFace) {
  return face === "QU" ? "QU" : face;
}

function wordFromPath(board: TileFace[], path: number[]) {
  if (!board.length || path.length === 0) return "";
  return path.map((i) => tileToWordFragment(board[i]!)).join("");
}

function areNeighbors4x4(a: number, b: number) {
  const ar = Math.floor(a / 4);
  const ac = a % 4;
  const br = Math.floor(b / 4);
  const bc = b % 4;
  const dr = Math.abs(ar - br);
  const dc = Math.abs(ac - bc);
  return dr <= 1 && dc <= 1 && !(dr === 0 && dc === 0);
}

function App() {
  const socket = useMemo(() => getSocket(), []);
  const [name, setName] = useState("");
  const [connected, setConnected] = useState(() => socket.connected);
  const [state, setState] = useState<PublicGameState>({
    phase: "lobby",
    players: [],
    vipPlayerId: null,
    sessionScoreboard: [],
    board: null,
    roundEndsAt: null
  });
  const [now, setNow] = useState(() => Date.now());
  const [word, setWord] = useState("");
  const [myWords, setMyWords] = useState<string[]>([]);
  const [roundSummary, setRoundSummary] = useState<{
    scores: { playerId: string; name: string; score: number }[];
    summaries: PlayerRoundSummary[];
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tilePath, setTilePath] = useState<number[]>([]);
  const tilePathRef = useRef(tilePath);
  tilePathRef.current = tilePath;
  const draggingTiles = useRef(false);
  /** Tap vs swipe: toggle-off-last happens on pointerup only when this qualifies as a tap. */
  const tileGesture = useRef<{
    startTile: number;
    /** Path end index before this pointerdown's updates. */
    pathEndAtDown: number | null;
    slopExceeded: boolean;
  } | null>(null);

  useEffect(() => {
    socket.on("state", setState);
    socket.on("myWords", (p) => setMyWords(p.words));
    socket.on("roundSummary", (p) => setRoundSummary(p));
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("toast", (t) => {
      // v1: just log; we’ll replace with UI toasts
      // eslint-disable-next-line no-console
      console.log(`${t.kind}: ${t.message}`);
    });
    return () => {
      socket.off("state", setState);
      socket.off("myWords");
      socket.off("roundSummary");
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
    };
  }, [socket]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const secondsLeft =
    state.roundEndsAt == null ? null : Math.max(0, Math.ceil((state.roundEndsAt - now) / 1000));

  const me = state.players.find((p) => p.id === socket.id);
  const joined = Boolean(me);
  const isSolo = state.players.length === 1;
  const myScore = roundSummary?.scores.find((s) => s.playerId === socket.id)?.score ?? null;
  const myRound = roundSummary?.summaries.find((s) => s.playerId === socket.id) ?? null;
  const mySessionTotal =
    state.sessionScoreboard.find((r) => r.playerId === socket.id)?.totalPoints ?? 0;
  const isVip = joined && state.vipPlayerId === socket.id;
  const soloBest = joined ? Number(localStorage.getItem(bestKey(me?.name ?? "")) ?? 0) : null;

  useEffect(() => {
    if (!joined || !me) return;
    const key = bestKey(me.name);
    const prev = Number(localStorage.getItem(key) ?? 0);
    if (isSolo) {
      if (state.phase === "results" && myScore != null && myScore > prev) {
        localStorage.setItem(key, String(myScore));
      }
    } else if (mySessionTotal > prev) {
      localStorage.setItem(key, String(mySessionTotal));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, isSolo, state.phase, myScore, mySessionTotal]);

  useEffect(() => {
    if (state.phase === "results") return;
    setRoundSummary(null);
  }, [state.phase]);

  const previewWord =
    state.board && tilePath.length ? wordFromPath(state.board, tilePath) : "";

  useEffect(() => {
    // New board / phase → reset selection
    setTilePath([]);
    draggingTiles.current = false;
    tileGesture.current = null;
  }, [state.board, state.phase, state.roundEndsAt]);

  function clearTileSelection() {
    setTilePath([]);
    draggingTiles.current = false;
    tileGesture.current = null;
  }

  function updatePathWithTile(idx: number) {
    if (!state.board) return;
    setTilePath((path) => {
      if (path.length === 0) return [idx];

      // Backtrack: tap previous tile
      if (path.length >= 2 && idx === path[path.length - 2]!) {
        return path.slice(0, -1);
      }

      // Jump back to earlier tile in the current path
      const existing = path.indexOf(idx);
      if (existing !== -1) return path.slice(0, existing + 1);

      const last = path[path.length - 1]!;
      if (!areNeighbors4x4(last, idx)) return path;
      if (path.includes(idx)) return path;
      return [...path, idx];
    });
  }

  function submitFromBoard() {
    const w = previewWord;
    if (!w) return;
    socket.emit("submitWord", { word: w });
    clearTileSelection();
    setWord("");
  }

  function tileIndexFromPoint(clientX: number, clientY: number): number | null {
    const els = document.elementsFromPoint(clientX, clientY);
    for (const el of els) {
      if (!(el instanceof HTMLElement)) continue;
      const tile = el.closest<HTMLElement>("[data-tile-idx]");
      if (!tile) continue;
      const raw = tile.dataset.tileIdx;
      if (!raw) continue;
      const idx = Number(raw);
      if (!Number.isFinite(idx)) continue;
      return idx;
    }
    return null;
  }

  function applyPointerToPath(e: ReactPointerEvent) {
    if (!draggingTiles.current) return;
    const g = tileGesture.current;
    const idx = tileIndexFromPoint(e.clientX, e.clientY);
    if (g && idx != null && idx !== g.startTile) g.slopExceeded = true;
    if (idx == null) return;
    updatePathWithTile(idx);
  }

  function renderBoard(board: TileFace[] | null) {
    if (!board) {
      return <div className="muted"></div>;
    }
    const canInteract = joined && state.phase === "inRound";
    return (
      <div
        className="boardSurface"
        onPointerDown={(e) => {
          if (!canInteract) return;
          const idx = tileIndexFromPoint(e.clientX, e.clientY);
          if (idx == null) return;
          const tp = tilePathRef.current;
          const pathEndAtDown = tp.length ? tp[tp.length - 1]! : null;
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          draggingTiles.current = true;
          tileGesture.current = {
            startTile: idx,
            pathEndAtDown,
            slopExceeded: false
          };
          updatePathWithTile(idx);
        }}
        onPointerMove={(e) => {
          if (!canInteract) return;
          if (!draggingTiles.current) return;
          applyPointerToPath(e);
        }}
        onPointerUp={(e) => {
          const g = tileGesture.current;
          draggingTiles.current = false;
          tileGesture.current = null;
          if (!g || g.slopExceeded) return;
          const endIdx = tileIndexFromPoint(e.clientX, e.clientY);
          if (endIdx !== g.startTile) return;
          if (g.pathEndAtDown !== g.startTile) return;
          setTilePath((p) => {
            if (p.length && p[p.length - 1] === g.startTile) return p.slice(0, -1);
            return p;
          });
        }}
        onPointerCancel={() => {
          draggingTiles.current = false;
          tileGesture.current = null;
        }}
        onPointerLeave={() => {
          // keep dragging; user may re-enter while holding
        }}
      >
        <div className="board">
          {board.map((face, idx) => {
            const pos = tilePath.indexOf(idx);
            const isSelected = pos !== -1;
            const isLast = tilePath.length && tilePath[tilePath.length - 1] === idx;
            return (
              <div
                className={["tile", isSelected ? "selected" : "", isLast ? "last" : ""].join(" ")}
                key={idx}
                data-tile-idx={String(idx)}
              >
                {face}
              </div>
            );
          })}
        </div>

        <div className="boardTray">
          <div className="boardPreview" aria-live="polite">
            {previewWord ? previewWord : <span className="muted">Trace tiles to build a word…</span>}
          </div>
          <div className="boardActions">
            <button
              className="secondary"
              type="button"
              disabled={!canInteract || tilePath.length === 0}
              onClick={() => clearTileSelection()}
            >
              Clear
            </button>
            <button
              className="primary"
              type="button"
              disabled={!canInteract || previewWord.length < 3}
              onClick={() => submitFromBoard()}
            >
              Submit word
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brandTitle">Boggle</div>
          <div className="brandSub">Multiplayer (v1)</div>
        </div>

        <div className="status">
          <button className="ghost" type="button" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
          <div className="pill">Players: {state.players.length}</div>
          <div className="pill">Phase: {state.phase}</div>
          {state.phase === "inRound" && secondsLeft != null ? (
            <div className="pill timer">{secondsLeft}s</div>
          ) : null}
        </div>
      </header>

      <main>
        <div className={joined ? "layout" : "layout layoutSingle"}>
          {joined ? (
            <section className="panel">
              {state.phase === "results" ? (
                <>
                  <h2 className="panelTitle">Round results</h2>
                  {myRound ? (
                    <>
                      <div className="muted">
                        Total: <b>{myRound.totalScore}</b>
                      </div>

                      <div className="tableWrap">
                        <table className="summaryTable">
                          <thead>
                            <tr>
                              <th>Word</th>
                              <th className="num">Pts</th>
                              <th>Note</th>
                            </tr>
                          </thead>
                          <tbody>
                            {myRound.words.length === 0 ? (
                              <tr>
                                <td colSpan={3} className="muted">
                                  No valid words accepted.
                                </td>
                              </tr>
                            ) : (
                              myRound.words.map((w) => (
                                <tr key={w.word}>
                                  <td>{w.word}</td>
                                  <td className="num">{w.points}</td>
                                  <td className="muted">
                                    {w.countsForScore ? "Counts" : "No points (duplicate across players)"}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>

                      <h3 className="subTitle">Invalid attempts</h3>
                      {myRound.invalid.length === 0 ? (
                        <div className="muted">None</div>
                      ) : (
                        <div className="tableWrap">
                          <table className="summaryTable">
                            <thead>
                              <tr>
                                <th>Word</th>
                                <th>Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {myRound.invalid.map((x) => (
                                <tr key={`${x.word}:${x.reason}`}>
                                  <td>{x.word || "(empty)"}</td>
                                  <td className="muted">{formatInvalidReason(x.reason)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="muted">Waiting for round summary…</div>
                  )}
                  <div className="row">
                    <button
                      className="primary"
                      disabled={!connected || !isVip}
                      onClick={() => socket.emit("startRound")}
                    >
                      Start round
                    </button>
                  </div>
                  {!isVip ? <div className="muted tinyHelp">Only the VIP can start rounds.</div> : null}
                </>
              ) : (
                <>
                  <h2 className="panelTitle">Board</h2>
                  {renderBoard(state.board)}
                  <div className="row">
                    <button
                      className="primary"
                      disabled={!connected || !joined || state.phase === "inRound" || !isVip}
                      onClick={() => socket.emit("startRound")}
                    >
                      Start round
                    </button>
                  </div>
                  {!isVip ? <div className="muted tinyHelp">Only the VIP can start rounds.</div> : null}
                </>
              )}
            </section>
          ) : null}

          <section className="panel">
            <h2 className="panelTitle">Join</h2>
            {joined ? (
              <div className="muted">
                You are {me?.name}
                {isVip ? <span className="vipBadge">VIP</span> : null}.
                {state.phase === "results" && myScore != null ? (
                  <>
                    {" "}
                    Round score: <b>{myScore}</b>
                    {!isSolo ? (
                      <>
                        {" • "}Session total: <b>{mySessionTotal}</b>
                      </>
                    ) : null}
                    {soloBest != null ? (
                      <>
                        {" "}
                        • Best: <b>{Math.max(soloBest, isSolo ? myScore : mySessionTotal)}</b>
                      </>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : (
              <div className="row">
                <input
                  className="input"
                  value={name}
                  placeholder="Your name"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    socket.emit("join", { name });
                  }}
                />
                <button className="primary" onClick={() => socket.emit("join", { name })}>
                  Join
                </button>
              </div>
            )}

            {joined && state.phase === "inRound" ? (
              <>
                <h2 className="panelTitle">Submit a word</h2>
                <div className="row">
                  <input
                    className="input"
                    value={word}
                    placeholder="Type a word"
                    onChange={(e) => {
                      clearTileSelection();
                      setWord(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      socket.emit("submitWord", { word });
                      setWord("");
                      clearTileSelection();
                    }}
                    disabled={!joined}
                  />
                  <button
                    className="primary"
                    onClick={() => {
                      socket.emit("submitWord", { word });
                      setWord("");
                      clearTileSelection();
                    }}
                    disabled={!joined}
                  >
                    Submit
                  </button>
                </div>

                <h2 className="panelTitle">Your words</h2>
                {myWords.length === 0 ? (
                  <div className="muted">No submissions yet.</div>
                ) : (
                  <div className="words">
                    {myWords.map((w) => (
                      <span className="wordChip" key={w}>
                        {w}
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : null}

            {joined && state.phase === "results" && !isSolo ? (
              <>
                <h2 className="panelTitle rankingsTitle">Session rankings</h2>
                <ol className="rankings">
                  {state.sessionScoreboard.map((r, idx) => (
                    <li key={r.playerId} className={r.playerId === socket.id ? "me" : undefined}>
                      <span className="rankNum">{idx + 1}.</span>{" "}
                      <span className="rankName">
                        {r.name}
                        {r.playerId === state.vipPlayerId ? <span className="vipBadge">VIP</span> : null}
                        {r.playerId === socket.id ? " (you)" : ""}
                      </span>
                      <span className="rankPts">{r.totalPoints}</span>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </section>
        </div>

        {joined ? (
          <details className="expando panelBottom">
            <summary>Players</summary>
            <ul className="players playersCompact">
              {state.players.map((p) => (
                <li key={p.id} className={p.id === socket.id ? "me" : undefined}>
                  {p.name}
                  {p.id === socket.id ? " (you)" : ""}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </main>

      {settingsOpen ? (
        <div
          className="modalBackdrop"
          role="presentation"
          onMouseDown={() => setSettingsOpen(false)}
        >
          <div className="modal" role="dialog" aria-modal="true" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <div className="modalTitle">Settings</div>
              <button className="ghost" type="button" onClick={() => setSettingsOpen(false)}>
                Close
              </button>
            </div>
            <div className="modalBody">
              {isSolo ? (
                <div className="muted">Solo mode uses only this round’s score; nothing carries over between rounds.</div>
              ) : (
                <>
                  <div className="muted">
                    Session scores accumulate across rounds until reset. Only the VIP can reset them.
                  </div>
                  <div className="row">
                    <button
                      className="danger"
                      type="button"
                      disabled={!isVip}
                      onClick={() => {
                        socket.emit("resetSessionScores");
                        setSettingsOpen(false);
                      }}
                    >
                      Reset session scores
                    </button>
                  </div>
                  {!isVip ? <div className="muted tinyHelp">Ask the VIP to reset scores.</div> : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default App;
