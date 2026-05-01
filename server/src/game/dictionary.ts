import fs from "node:fs";
import path from "node:path";

let dictionaryWords: Set<string> | null = null;

function findDictionaryPath() {
  if (process.env.DICTIONARY_PATH) return process.env.DICTIONARY_PATH;
  const candidates = [
    path.resolve(process.cwd(), "server", "data", "words_alpha.txt"), // run from monorepo root
    path.resolve(process.cwd(), "data", "words_alpha.txt") // run from /server
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0]!;
}

export function loadDictionary(dictPath = findDictionaryPath()) {
  const raw = fs.readFileSync(dictPath, "utf8");
  const set = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (!w) continue;
    if (!/^[a-z]+$/.test(w)) continue;
    if (w.length < 3) continue;
    set.add(w);
  }
  dictionaryWords = set;
}

export function isValidDictionaryWord(word: string) {
  if (!dictionaryWords) throw new Error("Dictionary not loaded");
  return dictionaryWords.has(word.toLowerCase());
}
