import type { Board4x4, TileFace } from "shared";

// 16 dice × 6 faces (classic shape). Each die merges our vowel-heavy faces with standard
// retail “New Boggle” faces (same 16 dice); vowel count per face pool is ~halfway between
// the two (~41 of 96 vowel faces vs ~49 heavy / ~33 standard).
const DICE: readonly (readonly TileFace[])[] = [
  ["R", "I", "O", "A", "B", "G"],
  ["I", "F", "E", "H", "E", "B"],
  ["D", "E", "N", "O", "W", "A"],
  ["U", "T", "O", "K", "N", "F"],
  ["H", "M", "S", "R", "A", "O"],
  ["L", "U", "P", "E", "T", "I"],
  ["A", "C", "I", "T", "O", "D"],
  ["Y", "L", "G", "K", "U", "I"],
  ["Qu", "B", "M", "J", "O", "A"],
  ["E", "H", "I", "S", "P", "O"],
  ["V", "E", "T", "I", "G", "A"],
  ["B", "A", "L", "I", "Y", "H"],
  ["E", "A", "I", "V", "N", "S"],
  ["R", "A", "L", "E", "S", "L"],
  ["U", "W", "I", "L", "R", "O"],
  ["P", "A", "C", "E", "M", "H"],
];

function randomInt(maxExclusive: number) {
  return Math.floor(Math.random() * maxExclusive);
}

function shuffleInPlace<T>(arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export function rollBoard4x4(): Board4x4 {
  const faces = DICE.map((die) => die[randomInt(die.length)]);
  shuffleInPlace(faces);
  return faces.map((f) => (f === "Qu" ? "QU" : f.toUpperCase()));
}
