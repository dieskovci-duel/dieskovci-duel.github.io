// Hľadanie kategórie podľa toho, čo hráč napísal: rovnaká, podobná alebo nová.

/** Iné slová pre kategórie v hre, bez diakritiky a malými písmenami. */
const ALIASES: Record<string, string[]> = {
  Rodina: ['my', 'doma', 'pribuzni', 'starki'],
  Slovensko: ['vlastiveda', 'slovaci'],
  Zemepis: ['geografia', 'svet', 'krajiny', 'staty', 'mesta', 'cestovanie', 'vlajky'],
  Príroda: ['biologia', 'zvierata', 'zivocichy', 'rastliny', 'stromy', 'les'],
  Veda: ['fyzika', 'chemia', 'matematika', 'vesmir', 'astronomia', 'vynalezy', 'technika'],
  'Ľudské telo': ['anatomia', 'zdravie', 'medicina', 'clovek'],
  História: ['dejiny', 'dejepis', 'minulost'],
  Literatúra: ['knihy', 'knizky', 'spisovatelia', 'poezia', 'basne', 'citanie'],
  Hudba: ['pesnicky', 'piesne', 'spevaci', 'kapely', 'muzika', 'hudobnici', 'hudobna'],
  Umenie: ['obrazy', 'maliari', 'maliarstvo', 'umelci', 'kultura', 'architektura'],
  Šport: ['futbol', 'hokej', 'tenis', 'olympiada'],
  Jedlo: ['kuchyna', 'varenie', 'potraviny', 'napoje', 'recepty', 'gastronomia'],
  Autá: ['automobily', 'motorky', 'motorizmus', 'doprava', 'vozidla'],
  Film: ['kino', 'herci'],
  Televízia: ['tv', 'telka', 'serialy', 'relacie'],
  Všeobecné: ['rozne', 'ine', 'ostatne', 'mix'],
  Mytológia: ['myty', 'baje', 'bohovia', 'povesti'],
  Počítače: ['pc', 'it', 'informatika', 'internet', 'programovanie', 'technologie'],
};

/** Bez diakritiky, veľkých písmen a znamienok. */
export const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Počet preklepov: vynechané, pridané, zamenené alebo prehodené písmeno. */
function typos(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Koľko preklepov sa ešte odpustí. Krátke slová sa ľahko pomýlia s iným. */
const slack = (a: string, b: string) => {
  const n = Math.min(a.length, b.length);
  return n < 4 ? 0 : n < 6 ? 1 : n < 10 ? 2 : 3;
};

function wordDistance(a: string, b: string, begun: boolean): number {
  if (a === b) return a.length > 2 ? 0.2 : Infinity;
  if (begun && a.length > 2 && b.startsWith(a)) return 0.35;
  // Spoločný základ slova: rodinné a rodina, slovenská a Slovensko.
  let stem = 0;
  while (stem < a.length && a[stem] === b[stem]) stem++;
  if (stem >= 4 && stem >= b.length * 0.6) return 0.4;
  return typos(a, b) <= Math.min(1, slack(a, b)) ? 0.5 : Infinity;
}

/** 0 je to isté, menej je bližšie, Infinity nie je podobné. `begun` uzná aj začiatok slova. */
function distance(a: string, b: string, begun: boolean): number {
  if (a === b) return 0;
  const n = typos(a, b);
  if (n <= slack(a, b)) return n / 10;
  return Math.min(...a.split(' ').flatMap((x) => b.split(' ').map((y) => wordDistance(x, y, begun))));
}

/** Podobné kategórie od najbližšej. */
export function similar(text: string, known: readonly string[]): string[] {
  const wanted = fold(text);
  if (!wanted) return [];
  return known
    .map((name) => ({
      name,
      far: Math.min(distance(wanted, fold(name), true), ...(ALIASES[name] ?? []).map((x) => distance(wanted, x, false) + 0.05)),
    }))
    .filter((x) => x.far < Infinity)
    .sort((x, y) => x.far - y.far || x.name.length - y.name.length)
    .map((x) => x.name);
}

/** Tá istá kategória, aj keď je napísaná bez dĺžňov alebo malými písmenami. */
export const same = (text: string, known: readonly string[]): string | undefined =>
  known.find((name) => fold(name) === fold(text));
