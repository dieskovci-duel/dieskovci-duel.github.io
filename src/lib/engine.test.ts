import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FAMILY, RULES, act, createMatch, devicesOf, drawContent, tally, tick, verdict, viewOf, vote,
  type Choice, type Format, type Match, type Player, type Question, type Side,
} from './engine.ts';

const load = (file: string): Question[] => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const all = [...load('questions.json'), ...load('opentdb.json')];
const none = new Set<string>();

const team = (side: Side, count: number): Player[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${side}${i}`, name: `${side}${i}`, side, device: `d${side}${i}`, dyslexic: false }));
const make = (sizes = [1, 1], format: Format = 'full') =>
  createMatch('m', [...team(0, sizes[0]), ...team(1, sizes[1])], drawContent(all, 'mix', format, none, none), 0);
const good = (m: Match) => m.options.indexOf(m.question!.a);
const bad = (m: Match) => m.options.findIndex((o, i) => o !== m.question!.a && !m.missed.includes(i));
const answer = (m: Match, option: number | null) => {
  assert.equal(act(m, { type: 'answer', option }), true);
  if (m.phase === 'suspense') tick(m, RULES.time.suspense);
};
const stake = (m: Match, value: number) => {
  assert.equal(act(m, { type: 'stake', value }), true);
  tick(m, RULES.time.staked);
  assert.equal(m.phase, 'answer');
};
const next = (m: Match) => assert.equal(act(m, { type: 'next' }), true);
function minute(m: Match, right: number) {
  assert.equal(act(m, { type: 'start' }), true);
  for (let i = 0; i < RULES.rapidQuestions; i++) {
    answer(m, i < right ? good(m) : bad(m));
    tick(m, RULES.time.rapidMark);
  }
  assert.equal(m.phase, 'rapidEnd');
}
function toRound(m: Match, round: 2 | 3) {
  next(m); minute(m, 0); next(m); minute(m, 0); next(m);
  if (round === 2) return;
  next(m);
  while (m.round === 2) {
    act(m, { type: 'pick', cat: m.content.board2.findIndex((b) => b.questions.length) });
    stake(m, 20);
    answer(m, good(m));
    next(m);
  }
}

test('1. kolo: 30 bodov za správnu, prémia 100 za všetkých desať', () => {
  const m = make();
  next(m); minute(m, 10);
  assert.deepEqual(m.scores, [400, 0]);
  next(m); minute(m, 7);
  assert.deepEqual(m.scores, [400, 210]);
  next(m);
  assert.equal(m.round, 2);
});

test('1. kolo: po minúte sa končí a vyhodnotenie čas nespotrebúva', () => {
  const m = make();
  next(m); act(m, { type: 'start' });
  tick(m, 20); answer(m, good(m)); tick(m, RULES.time.rapidMark);
  assert.equal(m.clock, 40);
  tick(m, 40);
  assert.equal(m.phase, 'rapidEnd');
  assert.deepEqual(m.scores, [30, 0]);
});

test('1. kolo: tím s dyslektikom má 75 sekúnd', () => {
  const time = (flags: boolean[]) => {
    const m = make([flags.length, 1]);
    flags.forEach((dyslexic, i) => (m.players[i].dyslexic = dyslexic));
    next(m);
    assert.equal(viewOf(m).limit, m.clock);
    return m.clock;
  };
  assert.equal(time([true]), 75);
  assert.equal(time([false]), 60);
  assert.equal(time([false, true]), 75);
  assert.equal(time([false, false, false]), 60);

  const m = make();
  m.players[0].dyslexic = true;
  next(m); act(m, { type: 'start' });
  tick(m, 74);
  assert.equal(m.phase, 'rapid');
  tick(m, 1);
  assert.equal(m.phase, 'rapidEnd');
  next(m);
  assert.equal(m.clock, 60, 'súperovi sa čas nemení');
});

test('2. kolo: súper môže po chybe získať alebo stratiť rovnakú stávku', () => {
  const m = make();
  toRound(m, 2); next(m);
  assert.equal(act(m, { type: 'pick', cat: 0 }), true);
  assert.equal(viewOf(m).question, null, 'pri stávke je vidieť iba kategóriu');
  assert.equal(act(m, { type: 'stake', value: 150 }), false, 'v 2. kole je strop 100');
  stake(m, 80);
  answer(m, bad(m));
  assert.equal(m.phase, 'steal');
  assert.equal(viewOf(m).answer, null);
  assert.deepEqual(m.scores, [-80, 0], 'dá sa ísť do mínusu');
  answer(m, good(m));
  assert.deepEqual(m.scores, [-80, 80]);
  next(m);
  assert.equal(m.side, 1);
  act(m, { type: 'pick', cat: 0 }); stake(m, 100);
  tick(m, RULES.time.answer);
  assert.deepEqual(m.scores, [-80, -20], 'mlčanie stojí stávku');
  answer(m, bad(m));
  assert.deepEqual(m.scores, [-180, -20]);
  assert.equal(m.phase, 'reveal');
  assert.equal(m.content.board2[0].questions.length, 0);
  next(m);
  assert.equal(act(m, { type: 'pick', cat: 0 }), false, 'vyčerpaná kategória');
  act(m, { type: 'pick', cat: 1 }); stake(m, 20); answer(m, null);
  const before = [...m.scores];
  answer(m, null);
  assert.deepEqual(m.scores, before, 'kto neriskuje, nestráca');
});

test('3. kolo: kategóriu vyberá súper, stávka do 350, súper neodpovedá', () => {
  const m = make();
  toRound(m, 3); next(m);
  const [a, b] = m.scores;
  assert.equal(m.side, 0);
  assert.equal(viewOf(m).active, 1, 'vyberá súper');
  act(m, { type: 'pick', cat: 0 });
  assert.equal(viewOf(m).active, 0, 'stávku určuje odpovedajúci');
  stake(m, 350);
  answer(m, bad(m));
  assert.equal(m.phase, 'reveal');
  assert.deepEqual(m.scores, [a - 350, b]);
});

test('slovo má vždy celý tím, ktorý je na rade', () => {
  const m = make([3, 2]);
  const active = () => viewOf(m).active;
  assert.equal(active(), null, 'titulok kola');
  next(m);
  assert.equal(active(), 0);
  act(m, { type: 'start' });
  for (let i = 0; i < 3; i++) {
    assert.equal(active(), 0);
    answer(m, null);
    tick(m, RULES.time.rapidMark);
  }
  tick(m, 60); next(m);
  assert.equal(active(), 1);
  minute(m, 0); next(m); next(m);
  act(m, { type: 'pick', cat: 0 }); stake(m, 20);
  assert.equal(active(), 0);
  act(m, { type: 'answer', option: bad(m) });
  assert.equal(active(), 0, 'napätie patrí tomu, kto odpovedal');
  tick(m, RULES.time.suspense);
  assert.equal(active(), 1, 'súper môže riskovať');
  act(m, { type: 'answer', option: bad(m) });
  assert.equal(active(), 1);
});

test('rezerva na sieť predlžuje čas na odpoveď', () => {
  const m = make();
  toRound(m, 2); next(m);
  act(m, { type: 'pick', cat: 0 }); stake(m, 20);
  tick(m, RULES.time.answer + 0.5, 1);
  assert.equal(m.phase, 'answer');
  assert.equal(viewOf(m).time, 0);
  tick(m, 0.6, 1);
  assert.equal(m.phase, 'steal');
});

test('náhodné zápasy: otázky sa neopakujú, odpoveď neunikne', () => {
  for (let game = 0; game < 60; game++) {
    const format: Format = game % 2 ? 'full' : 'short';
    let m = make([1 + (game % 4), 1 + ((game >> 2) % 4)], format);
    const asked = new Set<string>();
    const turns = { 2: 0, 3: 0 };
    let last = '';
    let lastPick = -1;
    for (let guard = 0; m.phase !== 'done'; guard++) {
      assert.ok(guard < 5000, 'zápas sa nekončí');
      m = JSON.parse(JSON.stringify(m));
      const v = viewOf(m);
      if (v.phase !== 'reveal' && v.phase !== 'rapidMark') assert.equal(v.answer, null);
      assert.ok(!('a' in (v.question ?? {})));
      if (m.question && m.question.id !== last) {
        last = m.question.id;
        assert.ok(!asked.has(last), 'otázka sa zopakovala');
        asked.add(last);
      }
      if (m.phase === 'pick' && m.step !== lastPick) {
        lastPick = m.step;
        turns[m.round as 2 | 3] += 1;
      }
      const r = Math.random();
      if (r < 0.15) tick(m, 100);
      else if (m.phase === 'pick') act(m, { type: 'pick', cat: Math.floor(Math.random() * v.board.length) });
      else if (m.phase === 'stake') act(m, { type: 'stake', value: 60 });
      else if (m.options.length && r < 0.9) act(m, { type: 'answer', option: Math.floor(Math.random() * 4) }) || tick(m, 0.5);
      else act(m, { type: 'start' }) || act(m, { type: 'next' }) || tick(m, 0.5);
    }
    assert.deepEqual(turns, format === 'full' ? { 2: 20, 3: 10 } : { 2: 10, 3: 6 });
  }
});

test('víťaz: body, potom počet správnych odpovedí, inak remíza', () => {
  const correct = (a: number[], b: number[]) => [a, b] as Match['correct'];
  assert.deepEqual(verdict({ scores: [-20, -50], correct: correct([0, 0, 0], [9, 9, 9]) }), { winner: 0, byAnswers: false });
  assert.deepEqual(verdict({ scores: [50, 50], correct: correct([5, 1, 1], [5, 2, 1]) }), { winner: 1, byAnswers: true });
  assert.deepEqual(verdict({ scores: [50, 50], correct: correct([4, 2, 1], [5, 2, 0]) }), { winner: 0, byAnswers: true });
  assert.deepEqual(verdict({ scores: [0, 0], correct: correct([1, 1, 1], [1, 1, 1]) }), { winner: null, byAnswers: false });
});

test('losovanie: vyradené nikdy, použité až nakoniec, rodinná kategória vždy', () => {
  const own = [1, 2, 3].map((i): Question => ({ id: `own-${i}`, q: `Q${i}`, a: 'a', wrong: ['b', 'c', 'd'], cat: FAMILY, level: 2 }));
  const retired = new Set(all.slice(0, 40).map((q) => q.id));
  const used = new Set(all.filter((q) => q.cat === 'Zemepis').slice(0, 30).map((q) => q.id));
  for (let i = 0; i < 30; i++) {
    const c = drawContent([...all, ...own], 'easy', 'full', used, retired);
    const flat = [...c.rapid.flat(), ...c.board2.flatMap((b) => b.questions), ...c.board3.flatMap((b) => b.questions)];
    assert.equal(flat.length, 50, 'ako v televízii');
    assert.equal(new Set(flat.map((q) => q.id)).size, 50);
    assert.ok(flat.every((q) => !retired.has(q.id) && !used.has(q.id)));
    assert.ok(c.board2.some((b) => b.cat === FAMILY) && c.board3.some((b) => b.cat === FAMILY));
  }
});

test('stávku najprv uvidia všetci, otázka a čas na odpoveď prídu až potom', () => {
  const m = make();
  toRound(m, 2);
  next(m);
  act(m, { type: 'pick', cat: 0 });
  assert.equal(act(m, { type: 'stake', value: 60 }), true);
  const v = viewOf(m);
  assert.deepEqual([v.phase, v.stake, v.question, v.options, v.running], ['staked', 60, null, [], false]);
  assert.equal(act(m, { type: 'stake', value: 100 }), false, 'stávka sa už nedá zmeniť');
  assert.equal(act(m, { type: 'answer', option: 0 }), false);
  tick(m, RULES.time.staked);
  assert.equal(m.phase, 'answer');
  assert.equal(viewOf(m).time, RULES.time.answer);
});

test('vlastná otázka v kategórii z hry padne prednostne, kým nebola použitá', () => {
  const own: Question = { id: 'own-1', q: 'Q', a: 'a', wrong: ['b', 'c', 'd'], cat: 'Zemepis', level: 2 };
  const drawn = (used: Set<string>) => {
    let boards = 0, hits = 0;
    for (let i = 0; i < 60; i++) {
      const c = drawContent([...all, own], 'hard', 'full', used, none);
      const items = [...c.board2, ...c.board3].filter((b) => b.cat === 'Zemepis').flatMap((b) => b.questions);
      if (items.length) boards++;
      if (items.includes(own)) hits++;
    }
    return { boards, hits };
  };
  const fresh = drawn(none);
  assert.ok(fresh.boards > 0 && fresh.hits === fresh.boards);
  assert.equal(drawn(new Set([own.id])).hits, 0, 'použitá čaká, kým sa minú ostatné');
});

test('kategórie od hráčov zaberú najviac polovicu tabule', () => {
  const cats = [FAMILY, 'Vianoce', 'Chata', 'Pes', 'Lego', 'Rybárčenie', 'Záhrada', 'Móda'];
  const own = cats.flatMap((cat, c) => [1, 2, 3].map((i): Question => ({ id: `own-${c}${i}`, q: `Q${c}${i}`, a: 'a', wrong: ['b', 'c', 'd'], cat, level: 2 })));
  for (const format of ['full', 'short'] as const) {
    for (let i = 0; i < 20; i++) {
      const c = drawContent([...all, ...own], 'mix', format, none, none);
      for (const board of [c.board2, c.board3]) {
        const made = board.filter((b) => cats.includes(b.cat));
        assert.ok(made.length >= 1 && board.length - made.length >= Math.floor(board.length / 2), `${format} ${made.length}/${board.length}`);
      }
    }
  }
});

test('súbory s otázkami sú v poriadku', () => {
  assert.equal(new Set(all.map((q) => q.id)).size, all.length);
  assert.equal(new Set(all.map((q) => q.q.toLowerCase())).size, all.length, 'otázka sa opakuje');
  for (const q of all) {
    assert.equal(new Set([q.a, ...q.wrong]).size, 4, q.id);
    assert.ok([1, 2, 3].includes(q.level) && q.q.trim() && q.cat, q.id);
  }
});

test('hlasovanie: odošle sa, až keď sa zhodnú všetci potrební', () => {
  const m = make([2, 1]);
  toRound(m, 2); next(m);
  const [a, b] = devicesOf(m.players, 0);
  const first: Choice = { type: 'pick', cat: 0 };
  vote(m, a, first);
  assert.equal(tally(m, [a, b]), false);
  vote(m, b, { type: 'pick', cat: 1 });
  assert.equal(tally(m, [a, b]), false);
  assert.equal(m.phase, 'pick');
  vote(m, b, { ...first });
  assert.equal(tally(m, [a, b]), true);
  assert.equal(m.phase, 'stake');
  assert.deepEqual(m.votes, {}, 'nový krok začína bez hlasov');
});

test('hlasovanie: hlas sa dá stiahnuť a neplatná voľba sa neráta', () => {
  const m = make([2, 1]);
  toRound(m, 2); next(m);
  const [a, b] = devicesOf(m.players, 0);
  vote(m, a, { type: 'pick', cat: 0 });
  vote(m, a, null);
  vote(m, b, { type: 'pick', cat: 0 });
  assert.equal(tally(m, [a, b]), false);
  vote(m, a, { type: 'pick', cat: 99 });
  vote(m, a, { type: 'stake', value: 40 });
  assert.equal(m.votes[a], undefined);
  assert.equal(tally(m, []), false, 'bez pripojených sa nerozhoduje');
  assert.equal(tally(m, [b]), true, 'na odpojeného sa nečaká');
});

test('hlasovanie: „neviem“ je tiež hlas a nezhoda do konca času je ako bez odpovede', () => {
  const m = make([2, 1]);
  toRound(m, 2); next(m);
  const [a, b] = devicesOf(m.players, 0);
  act(m, { type: 'pick', cat: 0 });
  stake(m, 40);
  vote(m, a, { type: 'answer', option: null });
  vote(m, b, { type: 'answer', option: good(m) });
  assert.equal(tally(m, [a, b]), false);
  tick(m, RULES.time.answer);
  assert.equal(m.phase, 'steal');
  assert.deepEqual(m.scores, [-40, 0]);
});

test('hlasovanie: hráči na jednom zariadení majú spolu jeden hlas', () => {
  const m = make([3, 1]);
  m.players[1].device = m.players[0].device;
  assert.deepEqual(devicesOf(m.players, 0), ['d00', 'd02']);
  assert.deepEqual(devicesOf(m.players, null), []);
});
