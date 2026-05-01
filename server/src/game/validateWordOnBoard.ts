import type { Board4x4 } from "shared";

function neighbors4x4(r: number, c: number) {
  const out: [number, number][] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr > 3 || nc < 0 || nc > 3) continue;
      out.push([nr, nc]);
    }
  }
  return out;
}

function tileMatchesPrefix(tile: string, word: string, i: number) {
  const t = tile.toUpperCase();
  if (t === "QU") return word.startsWith("QU", i);
  return word[i] === t;
}

function consumeTileLetters(tile: string, i: number) {
  const t = tile.toUpperCase();
  if (t === "QU") return i + 2;
  return i + 1;
}

export function validateWordOnBoard(board: Board4x4, wordRaw: string): boolean {
  const word = wordRaw.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (word.length < 3) return false;

  const visited = new Uint8Array(16);

  function dfsFrom(idx: number, pos: number): boolean {
    if (pos === word.length) return true;

    const r = Math.floor(idx / 4);
    const c = idx % 4;

    for (const [nr, nc] of neighbors4x4(r, c)) {
      const nidx = nr * 4 + nc;
      if (visited[nidx]) continue;

      const tile = board[nidx]!;
      if (!tileMatchesPrefix(tile, word, pos)) continue;

      visited[nidx] = 1;
      const nextPos = consumeTileLetters(tile, pos);
      const ok = dfsFrom(nidx, nextPos);
      visited[nidx] = 0;
      if (ok) return true;
    }

    return false;
  }

  for (let i = 0; i < 16; i++) {
    visited.fill(0);

    const tile = board[i]!;
    if (!tileMatchesPrefix(tile, word, 0)) continue;

    visited[i] = 1;
    const nextPos = consumeTileLetters(tile, 0);
    if (nextPos === word.length) return true;
    if (dfsFrom(i, nextPos)) return true;
  }

  return false;
}
