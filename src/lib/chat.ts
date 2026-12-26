import type { Player, Side } from './engine.ts';

// Chat bez DOM-u a siete, aby sa dal testovať samostatne. Správy čísluje a rozposiela hostiteľ.

export interface Note {
  /** Poradie, podľa neho sa spozná nová správa. */
  n: number;
  /** Správu píše hráč, oznam píše hra. */
  kind: 'say' | 'info';
  device: string;
  name: string;
  /** Tím autora. */
  side: Side | null;
  /** Komu je určená, `null` znamená všetkým. */
  to: Side | null;
  text: string;
}

export const CHAT_LENGTH = 120;
/** Toľkoto posledných správ ide s každým obrazom hry, takže žiadna sa cestou nestratí. */
export const CHAT_SENT = 20;
const CHAT_KEPT = 100;

const NEWS = {
  away: ['je mimo hry', 'sú mimo hry'],
  back: ['je späť', 'sú späť'],
  left: ['odchádza z hry', 'odchádzajú z hry'],
} as const;

const on = (players: readonly Player[], device: string) => players.filter((p) => p.device === device);
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} a ${names.at(-1)}` : names[0] ?? '');

/** Tímy, za ktoré zariadenie hrá. */
export const sidesOf = (players: readonly Player[], device: string): Side[] => [...new Set(on(players, device).map((p) => p.side))];

/** Rozhovor tímu, `null` je spoločný pre všetkých. */
export type Channel = Side | null;

/** Rozhovory, do ktorých zariadenie vidí. */
export const channelsOf = (players: readonly Player[], device: string): Channel[] => [null, ...sidesOf(players, device)];

/** Oznamy hry patria do každého rozhovoru. */
export const inChannel = (note: Note, channel: Channel) => note.kind === 'info' || note.to === channel;

/** Počet neprečítaných správ. `read` drží číslo poslednej prečítanej v každom rozhovore. */
export const unread = (chat: readonly Note[], channel: Channel, device: string, read: Record<string, number>) =>
  chat.filter((x) => x.kind === 'say' && x.to === channel && x.device !== device && x.n > (read[`${channel}`] ?? 0)).length;

export function append(chat: readonly Note[], note: Omit<Note, 'n'>): Note[] {
  return [...chat, { ...note, n: (chat.at(-1)?.n ?? 0) + 1 }].slice(-CHAT_KEPT);
}

/** Správa od hráča. Vráti null, ak je prázdna alebo mieri do cudzieho tímu. */
export function spoken(players: readonly Player[], device: string, text: unknown, to: unknown, fallback: string): Omit<Note, 'n'> | null {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, CHAT_LENGTH);
  const sides = sidesOf(players, device);
  if (!clean || (to !== null && !sides.includes(to as Side))) return null;
  return {
    kind: 'say', device, name: listed(on(players, device).map((p) => p.name)) || fallback,
    side: sides.length === 1 ? sides[0] : null, to: to as Side | null, text: clean,
  };
}

/** Oznam o hráčoch na zariadení. Kto nehrá, o tom sa nepíše. */
export function news(players: readonly Player[], device: string, what: keyof typeof NEWS): Omit<Note, 'n'> | null {
  const names = on(players, device).map((p) => p.name);
  if (!names.length) return null;
  return { kind: 'info', device: '', name: '', side: null, to: null, text: `${listed(names)} ${NEWS[what][names.length > 1 ? 1 : 0]}` };
}

/** K správam, ktoré zariadenie má, pridá nové od hostiteľa. */
export function merge(mine: Note[], sent: readonly Note[]): Note[] {
  const last = mine.at(-1)?.n ?? 0;
  // Menšie číslo než posledné znamená, že hostiteľ začal odznova.
  if ((sent.at(-1)?.n ?? 0) < last) return [...sent];
  const fresh = sent.filter((x) => x.n > last);
  return fresh.length ? [...mine, ...fresh].slice(-CHAT_KEPT) : mine;
}
