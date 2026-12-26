import type { Difficulty, Format, Question } from './engine.ts';

// Nastavenia, vlastné a vyradené otázky ostávajú v tomto zariadení.
const KEY = 'duel:v1';

interface SavedPlayer { name: string; dyslexic: boolean }

interface Saved {
  /** Hráči z poslednej hry na jednom zariadení. */
  teams: [SavedPlayer[], SavedPlayer[]];
  difficulty: Difficulty;
  format: Format;
  sound: boolean;
  used: string[];
  retired: string[];
  own: Question[];
}

const defaults = (): Saved => ({
  teams: [[], []],
  difficulty: 'mix',
  format: 'full',
  sound: true,
  used: [],
  retired: [],
  own: [],
});

function load(): Saved {
  try {
    const data: Saved = { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    // Staršia verzia ukladala iba mená.
    data.teams = data.teams.map((team) =>
      team.map((p: SavedPlayer | string) => (typeof p === 'string' ? { name: p, dyslexic: false } : p))) as Saved['teams'];
    return data;
  } catch {
    return defaults();
  }
}

export const saved = $state<Saved>(load());

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Súkromné okno alebo plné úložisko: hra beží ďalej, len si nič nezapamätá.
  }
}
