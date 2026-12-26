import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { same, similar } from './categories.ts';

const load = (file: string): { cat: string }[] => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const known = [...new Set(['Rodina', ...[...load('questions.json'), ...load('opentdb.json')].map((q) => q.cat)])];

test('tá istá kategória bez ohľadu na diakritiku a veľkosť písmen', () => {
  for (const name of known) {
    assert.equal(same(` ${name.toUpperCase()} `, known), name);
    assert.equal(same(name.normalize('NFD').replace(/\p{M}/gu, ''), known), name);
    assert.equal(similar(name, known)[0], name);
  }
  assert.equal(same('Zemepisy', known), undefined);
  assert.equal(same('', known), undefined);
});

test('podobná kategória: preklep, iný tvar, časť názvu aj iné slovo', () => {
  const cases: Record<string, string> = {
    Zemepys: 'Zemepis', zmeepis: 'Zemepis', Geografia: 'Zemepis', geografie: 'Zemepis', 'Hlavné mestá': 'Zemepis',
    Filmy: 'Film', 'filmové hlášky': 'Film', Športy: 'Šport', Futbal: 'Šport', hist: 'História', Dejepis: 'História',
    telo: 'Ľudské telo', 'Slovenská hudba': 'Hudba', 'Slovenské hrady': 'Slovensko', Auto: 'Autá', TV: 'Televízia',
    'Rodinné dovolenky': 'Rodina', 'Naša rodina': 'Rodina', Zvieratká: 'Príroda', Knihy: 'Literatúra', Mitológia: 'Mytológia',
  };
  for (const [text, name] of Object.entries(cases)) assert.equal(similar(text, known)[0], name, text);
});

test('nová kategória sa na nič nepodobá', () => {
  for (const text of ['Rybárčenie', 'Harry Potter', 'Vianoce', 'Lego', 'Záhrada', 'Náš pes Rexo', 'Hrady', 'Móda', 'X', '?!']) {
    assert.deepEqual(similar(text, known), [], text);
  }
});

test('ponúkne aj kategóriu, ktorú pridal hráč', () => {
  assert.equal(similar('rybarcenia', [...known, 'Rybárčenie'])[0], 'Rybárčenie');
});
