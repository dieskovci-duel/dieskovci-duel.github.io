// Pravidlá podľa štatútu televíznej súťaže Duel. Bez DOM-u, Svelte a siete,
// aby sa dali testovať samostatne. Stav je čistý JSON, dá sa uložiť aj poslať.

export type Side = 0 | 1;
export type Level = 1 | 2 | 3;
export type Difficulty = 'easy' | 'mix' | 'hard';
export type Format = 'full' | 'short';
export type Rng = () => number;

export interface Question {
  id: string;
  q: string;
  /** Správna odpoveď. */
  a: string;
  /** Tri nesprávne odpovede. */
  wrong: string[];
  cat: string;
  level: Level;
}

export interface Player {
  id: string;
  name: string;
  side: Side;
  /** Zariadenie, z ktorého hráč hrá. */
  device: string;
  /** V 1. kole má viac času na čítanie. */
  dyslexic: boolean;
}

export const MAX_TEAM = 4;
export const FAMILY = 'Rodina';
/** Kategória potrebuje dve otázky do 2. kola a jednu do 3. kola. */
export const CATEGORY_MIN = 3;
/** Otázky, ktoré pridali hráči. */
export const OWN = 'own-';
const isOwn = (q: Question) => q.id.startsWith(OWN);

export const RULES = {
  rapidQuestions: 10,
  /** Čas tímu na 1. kolo. Tím s dyslektikom ho má viac. */
  rapidSeconds: 60,
  rapidSecondsDyslexic: 75,
  rapidPoints: 30,
  rapidBonus: 100,
  stakes: { 2: [20, 40, 60, 80, 100], 3: [20, 40, 60, 80, 100, 150, 200, 250, 300, 350] },
  /** Počet kategórií v 2. a 3. kole. V 2. kole má každá dve otázky, v 3. jednu. */
  boards: { full: [10, 10], short: [5, 6] },
  time: {
    round: 7, ready: 45, rapidMark: 0.9, rapidEnd: 6,
    pick: 30, stake: 20, staked: 1.9, answer: 20, steal: 12, suspense: 1.3, reveal: 6,
  },
} as const;

/**
 * round     titulok kola
 * ready     tím sa chystá na svoju minútu
 * rapid     1. kolo, beží minúta
 * rapidMark krátke vyhodnotenie, čas stojí
 * rapidEnd  súhrn minúty
 * pick      výber kategórie
 * stake     výber stávky
 * staked    všetci vidia, koľko sa stavilo, otázka je ešte skrytá
 * answer    odpovedá tím, ktorý je na rade
 * steal     2. kolo: súper môže riskovať za rovnakú stávku
 * suspense  odpoveď je zamknutá, napätá pauza
 * reveal    správna odpoveď je odkrytá
 * done      koniec
 */
export type Phase =
  | 'round' | 'ready' | 'rapid' | 'rapidMark' | 'rapidEnd'
  | 'pick' | 'stake' | 'staked' | 'answer' | 'steal' | 'suspense' | 'reveal' | 'done';

export type Action =
  | { type: 'start' }
  | { type: 'pick'; cat: number }
  | { type: 'stake'; value: number }
  /** `null` znamená „neviem“, v boji o súperovu otázku „neriskujem“. */
  | { type: 'answer'; option: number | null }
  | { type: 'next' };

/** Rozhodnutie tímu. Keď hrá z viacerých zariadení, hlasuje oň. */
export type Choice = Extract<Action, { type: 'pick' | 'stake' | 'answer' }>;

interface BoardItem { cat: string; questions: Question[] }
export interface Content { rapid: [Question[], Question[]]; board2: BoardItem[]; board3: BoardItem[] }
export interface Change { side: Side; delta: number }

export interface Match {
  id: string;
  players: Player[];
  content: Content;
  starter: Side;
  round: 1 | 2 | 3;
  /** Tím, ktorého otázka sa hrá. */
  side: Side;
  /** Poradie ťahu v kole. */
  turn: number;
  phase: Phase;
  time: number;
  limit: number;
  /** Zostatok času v 1. kole a jeho plná dĺžka pre tím, ktorý hrá. */
  clock: number;
  clockLimit: number;
  /** Rastie pri každej zmene, podľa neho sa odmietnu oneskorené akcie. */
  step: number;
  question: Question | null;
  options: string[];
  picked: number | null;
  missed: number[];
  stake: number;
  stealing: boolean;
  /** Potvrdené hlasy podľa zariadenia. Platia len v kroku, v ktorom padli. */
  votes: Record<string, Choice>;
  changes: Change[];
  marks: [boolean[], boolean[]];
  scores: [number, number];
  /** Správne odpovede tímov po kolách. */
  correct: [[number, number, number], [number, number, number]];
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const LEVELS: Record<Difficulty, [Level[], Level[], Level[]]> = {
  easy: [[1], [1, 2], [1, 2]],
  mix: [[1, 2], [1, 2, 3], [2, 3]],
  hard: [[2], [2, 3], [3]],
};

/**
 * Vylosuje otázky na celý zápas. Prednosť majú tie, ktoré ešte nepadli
 * a sedia obtiažnosťou. Vyradené sa nepoužijú nikdy.
 */
export function drawContent(
  all: readonly Question[],
  difficulty: Difficulty,
  format: Format,
  used: ReadonlySet<string>,
  retired: ReadonlySet<string>,
  rng: Rng = Math.random,
): Content {
  const free = new Set(shuffle(all.filter((q) => !retired.has(q.id)), rng));
  const take = (round: 0 | 1 | 2, count: number, cat?: string): Question[] => {
    const levels = LEVELS[difficulty][round];
    const cost = (q: Question) => {
      if (used.has(q.id)) return isOwn(q) || levels.includes(q.level) ? 2 : 3;
      // Vlastná otázka by sa medzi desiatkami iných v kategórii stratila, preto ide prvá.
      if (isOwn(q)) return cat ? -1 : 0;
      return levels.includes(q.level) ? 0 : 1;
    };
    const best = [...free].filter((q) => !cat || q.cat === cat).sort((x, y) => cost(x) - cost(y)).slice(0, count);
    best.forEach((q) => free.delete(q));
    return best;
  };

  const counts = new Map<string, number>();
  for (const q of free) counts.set(q.cat, (counts.get(q.cat) ?? 0) + 1);
  const cats = [...counts].filter(([, n]) => n >= CATEGORY_MIN).map(([cat]) => cat);
  const builtIn = new Set(all.filter((q) => !isOwn(q)).map((q) => q.cat));
  // Kategórie od hráčov majú prednosť, zaberú však najviac polovicu tabule. Rodina ide prvá.
  const choose = (count: number) => {
    const made = shuffle(cats.filter((cat) => !builtIn.has(cat)), rng)
      .sort((x, y) => Number(y === FAMILY) - Number(x === FAMILY))
      .slice(0, Math.floor(count / 2));
    const rest = shuffle(cats.filter((cat) => !made.includes(cat)), rng)
      .sort((x, y) => Number(builtIn.has(y)) - Number(builtIn.has(x)));
    return shuffle([...made, ...rest].slice(0, count), rng);
  };
  const [n2, n3] = RULES.boards[format];
  const cats3 = choose(n3);
  if (cats3.length % 2) cats3.pop();
  const content: Content = {
    board3: cats3.map((cat) => ({ cat, questions: take(2, 1, cat) })),
    board2: choose(n2).map((cat) => ({ cat, questions: take(1, 2, cat) })),
    rapid: [take(0, RULES.rapidQuestions), take(0, RULES.rapidQuestions)],
  };
  if (!content.board2.length || !content.board3.length || content.rapid[1].length < RULES.rapidQuestions) {
    throw new Error('Málo otázok');
  }
  return content;
}

export function createMatch(id: string, players: Player[], content: Content, starter: Side): Match {
  const m: Match = {
    id, players, content, starter,
    round: 1, side: starter, turn: 0,
    phase: 'round', time: 0, limit: 0, clock: RULES.rapidSeconds, clockLimit: RULES.rapidSeconds, step: 0,
    question: null, options: [], picked: null, missed: [], stake: 0, stealing: false, votes: {}, changes: [],
    marks: [[], []], scores: [0, 0], correct: [[0, 0, 0], [0, 0, 0]],
  };
  enter(m, 'round', RULES.time.round);
  return m;
}

const board = (m: Match) => (m.round === 3 ? m.content.board3 : m.content.board2);
const turnsLeft = (m: Match) => board(m).some((b) => b.questions.length > 0);

function enter(m: Match, phase: Phase, seconds: number) {
  m.phase = phase;
  m.time = m.limit = seconds;
  m.votes = {};
  m.step += 1;
}

/** Čas tímu na 1. kolo. Odpovedajú spolu, takže stačí jeden dyslektik. */
const rapidTime = (m: Match, side: Side): number =>
  m.players.some((p) => p.side === side && p.dyslexic) ? RULES.rapidSecondsDyslexic : RULES.rapidSeconds;

/** Tím, ktorý má práve slovo. Hrať zaňho môže ktorýkoľvek jeho hráč. */
export function activeSide(m: Pick<Match, 'phase' | 'round' | 'side' | 'stealing'>): Side | null {
  switch (m.phase) {
    case 'pick': return m.round === 3 ? other(m.side) : m.side;
    case 'steal': return other(m.side);
    case 'suspense': return m.stealing ? other(m.side) : m.side;
    case 'ready': case 'rapid': case 'rapidMark': case 'stake': case 'staked': case 'answer': return m.side;
    default: return null;
  }
}

function show(m: Match, q: Question, rng: Rng) {
  m.question = q;
  m.options = shuffle([q.a, ...q.wrong], rng);
  m.picked = null;
  m.missed = [];
  m.changes = [];
  m.stealing = false;
}

function clear(m: Match) {
  m.question = null;
  m.options = [];
  m.picked = null;
  m.missed = [];
  m.changes = [];
  m.stealing = false;
  m.stake = 0;
}

function askRapid(m: Match, rng: Rng) {
  show(m, m.content.rapid[m.side][m.marks[m.side].length], rng);
  enter(m, 'rapid', m.clockLimit);
}

function endRapid(m: Match) {
  const all = m.marks[m.side].filter(Boolean).length === RULES.rapidQuestions;
  clear(m);
  if (all) score(m, m.side, RULES.rapidBonus);
  enter(m, 'rapidEnd', RULES.time.rapidEnd);
}

function readyTeam(m: Match, side: Side) {
  m.side = side;
  m.clock = m.clockLimit = rapidTime(m, side);
  clear(m);
  enter(m, 'ready', RULES.time.ready);
}

function beginTurn(m: Match) {
  m.side = m.turn % 2 ? other(m.starter) : m.starter;
  clear(m);
  enter(m, 'pick', RULES.time.pick);
}

function beginRound(m: Match, round: 2 | 3) {
  m.round = round;
  m.turn = 0;
  m.side = m.starter;
  clear(m);
  enter(m, 'round', RULES.time.round);
}

function score(m: Match, side: Side, delta: number) {
  m.scores[side] += delta;
  m.changes.push({ side, delta });
}

const isRight = (m: Match) => m.picked !== null && m.options[m.picked] === m.question!.a;

/** Vyhodnotí odpoveď po napätej pauze alebo po vypršaní času. */
function settle(m: Match) {
  const who = m.stealing ? other(m.side) : m.side;
  if (isRight(m)) {
    m.correct[who][m.round - 1] += 1;
    score(m, who, m.stake);
    enter(m, 'reveal', RULES.time.reveal);
    return;
  }
  if (m.picked !== null) m.missed.push(m.picked);
  // Tím na rade prehrá stávku aj mlčaním, súper len vtedy, keď sa pomýlil.
  if (!m.stealing || m.picked !== null) score(m, who, -m.stake);
  m.picked = null;
  if (m.round === 2 && !m.stealing) {
    m.stealing = true;
    enter(m, 'steal', RULES.time.steal);
  } else {
    enter(m, 'reveal', RULES.time.reveal);
  }
}

function proceed(m: Match) {
  if (m.phase === 'round') {
    if (m.round === 1) readyTeam(m, m.starter);
    else beginTurn(m);
  } else if (m.phase === 'rapidEnd') {
    if (m.side === m.starter) readyTeam(m, other(m.starter));
    else beginRound(m, 2);
  } else if (m.phase === 'reveal') {
    m.turn += 1;
    if (turnsLeft(m)) beginTurn(m);
    else if (m.round === 2) beginRound(m, 3);
    else {
      clear(m);
      enter(m, 'done', 0);
    }
  }
}

/** Dá sa akcia v tejto chvíli vykonať? */
function valid(m: Match, action: Action): boolean {
  switch (action.type) {
    case 'next': return m.phase === 'round' || m.phase === 'rapidEnd' || m.phase === 'reveal';
    case 'start': return m.phase === 'ready';
    case 'pick': return m.phase === 'pick' && !!board(m)[action.cat]?.questions.length;
    case 'stake': return m.phase === 'stake' && m.round !== 1 && (RULES.stakes[m.round] as readonly number[]).includes(action.value);
    case 'answer':
      if (m.phase !== 'rapid' && m.phase !== 'answer' && m.phase !== 'steal') return false;
      return action.option === null || (action.option in m.options && !m.missed.includes(action.option));
    default: return false;
  }
}

/** Vykoná akciu hráča. Vráti false, ak v tejto chvíli nie je platná. */
export function act(m: Match, action: Action, rng: Rng = Math.random): boolean {
  if (!valid(m, action)) return false;
  switch (action.type) {
    case 'next':
      proceed(m);
      return true;
    case 'start':
      askRapid(m, rng);
      return true;
    case 'pick':
      show(m, board(m)[action.cat].questions.shift()!, rng);
      enter(m, 'stake', RULES.time.stake);
      return true;
    case 'stake':
      m.stake = action.value;
      enter(m, 'staked', RULES.time.staked);
      return true;
    case 'answer': {
      const { option } = action;
      if (m.phase === 'rapid') {
        m.picked = option;
        const right = isRight(m);
        m.marks[m.side].push(right);
        if (right) {
          m.correct[m.side][0] += 1;
          score(m, m.side, RULES.rapidPoints);
        } else if (option !== null) m.missed.push(option);
        enter(m, 'rapidMark', RULES.time.rapidMark);
        return true;
      }
      m.picked = option;
      if (option === null) settle(m);
      else enter(m, 'suspense', RULES.time.suspense);
      return true;
    }
  }
}

/** Zariadenia, z ktorých tím hrá. Ak je ich viac, o každom rozhodnutí hlasujú. */
export const devicesOf = (players: readonly Player[], side: Side | null): string[] =>
  [...new Set(players.filter((p) => p.side === side).map((p) => p.device))];

const valueOf = (c: Choice) => (c.type === 'pick' ? c.cat : c.type === 'stake' ? c.value : c.option);
export const sameChoice = (a: Choice, b: Choice) => a.type === b.type && valueOf(a) === valueOf(b);

/** Zapíše hlas zariadenia, `null` ho stiahne. */
export function vote(m: Match, device: string, choice: Choice | null) {
  if (!choice) delete m.votes[device];
  else if (valid(m, choice)) m.votes[device] = choice;
}

/** Ak sa všetky zariadenia v `needed` zhodli, ich voľbu vykoná. */
export function tally(m: Match, needed: readonly string[], rng: Rng = Math.random): boolean {
  const [first, ...rest] = needed.map((device) => m.votes[device]);
  return !!first && rest.every((v) => v && sameChoice(v, first)) && act(m, first, rng);
}

/**
 * Posunie čas. `grace` je rezerva v sekundách na cestu odpovede po sieti.
 * Kto nevyberie kategóriu alebo stávku včas, tomu vyberie hra.
 */
export function tick(m: Match, seconds: number, grace = 0, rng: Rng = Math.random) {
  if (m.phase === 'done') return;
  if (m.phase === 'rapid') {
    m.clock = Math.max(0, m.clock - seconds);
    if (m.clock === 0) endRapid(m);
    return;
  }
  m.time -= seconds;
  const waits = m.phase === 'pick' || m.phase === 'stake' || m.phase === 'answer' || m.phase === 'steal';
  if (m.time > (waits ? -grace : 0)) return;

  switch (m.phase) {
    case 'ready':
      askRapid(m, rng);
      break;
    case 'rapidMark':
      if (m.marks[m.side].length >= RULES.rapidQuestions) endRapid(m);
      else askRapid(m, rng);
      break;
    case 'pick': {
      const open = board(m).flatMap((b, i) => (b.questions.length ? [i] : []));
      act(m, { type: 'pick', cat: open[Math.floor(rng() * open.length)] }, rng);
      break;
    }
    case 'stake':
      act(m, { type: 'stake', value: RULES.stakes[2][0] }, rng);
      break;
    case 'staked':
      enter(m, 'answer', RULES.time.answer);
      break;
    case 'answer':
    case 'steal':
    case 'suspense':
      settle(m);
      break;
    default:
      proceed(m);
  }
}

/** Pri rovnosti bodov rozhoduje počet správnych odpovedí: spolu, potom v 3., 2. a 1. kole. */
export function verdict(m: Pick<Match, 'scores' | 'correct'>): { winner: Side | null; byAnswers: boolean } {
  const sum = (s: Side) => m.correct[s].reduce((x, y) => x + y, 0);
  const pairs = [
    m.scores,
    [sum(0), sum(1)],
    ...[2, 1, 0].map((r) => [m.correct[0][r], m.correct[1][r]]),
  ];
  const decisive = pairs.findIndex(([x, y]) => x !== y);
  if (decisive < 0) return { winner: null, byAnswers: false };
  return { winner: pairs[decisive][0] > pairs[decisive][1] ? 0 : 1, byAnswers: decisive > 0 };
}

/** To, čo vidia hráči. Správna odpoveď je v ňom až po odhalení. */
export interface View {
  id: string;
  step: number;
  phase: Phase;
  paused: boolean;
  round: 1 | 2 | 3;
  side: Side;
  turn: number;
  turns: number;
  players: Player[];
  /** Tím, ktorý má práve slovo. */
  active: Side | null;
  time: number;
  limit: number;
  running: boolean;
  board: { cat: string; left: number }[];
  question: { id: string; q: string; cat: string } | null;
  /** V kroku stávky je známa len kategória. */
  cat: string | null;
  options: string[];
  picked: number | null;
  missed: number[];
  answer: number | null;
  stake: number;
  stealing: boolean;
  /** Hlasy tímu na rade. Súperovi sa ukazuje len ich počet. */
  votes: Match['votes'];
  changes: Change[];
  marks: [boolean[], boolean[]];
  scores: [number, number];
  correct: Match['correct'];
}

export function viewOf(m: Match, paused = false): View {
  const open = m.phase === 'reveal' || m.phase === 'rapidMark';
  const q = m.phase === 'stake' || m.phase === 'staked' ? null : m.question;
  const rapid = m.phase === 'rapid' || m.phase === 'rapidMark' || m.phase === 'ready';
  const per = m.round === 2 ? 2 : 1;
  return {
    id: m.id, step: m.step, phase: m.phase, paused, round: m.round, side: m.side,
    turn: m.turn, turns: m.round === 1 ? 2 : board(m).length * per,
    players: m.players, active: activeSide(m),
    time: rapid ? m.clock : Math.max(0, m.time),
    limit: rapid ? m.clockLimit : m.limit,
    running: !paused && ['rapid', 'pick', 'stake', 'answer', 'steal'].includes(m.phase),
    board: m.round === 1 ? [] : board(m).map((b) => ({ cat: b.cat, left: b.questions.length })),
    question: q && { id: q.id, q: q.q, cat: q.cat },
    cat: m.question?.cat ?? null,
    options: q ? m.options : [],
    picked: m.picked, missed: m.missed,
    answer: open && m.question ? m.options.indexOf(m.question.a) : null,
    stake: m.stake, stealing: m.stealing, votes: m.votes, changes: m.changes,
    marks: m.marks, scores: m.scores, correct: m.correct,
  };
}
