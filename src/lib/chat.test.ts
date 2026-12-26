import test from 'node:test';
import assert from 'node:assert/strict';
import type { Player, Side } from './engine.ts';
import { CHAT_LENGTH, append, channelsOf, inChannel, merge, news, spoken, unread, type Note } from './chat.ts';

const p = (name: string, side: Side, device: string): Player => ({ id: name, name, side, device, dyslexic: false });
const players = [p('Ema', 0, 'a'), p('Jan', 0, 'b'), p('Zora', 1, 'c'), p('Ivo', 1, 'c')];
const say = (chat: Note[], device: string, text: string, to: Side | null = null) => append(chat, spoken(players, device, text, to, 'Hostiteľ')!);

test('chat: tímovú správu vidí len tím, ostatné všetci', () => {
  const [all, team] = say(say([], 'a', 'Ahoj'), 'a', 'Dajme B', 0);
  const sees = (note: Note) => ['a', 'b', 'c', 'tv'].map((d) => channelsOf(players, d).some((c) => inChannel(note, c)));
  assert.deepEqual(sees(all), [true, true, true, true]);
  assert.deepEqual(sees(team), [true, true, false, false]);
  assert.equal(spoken(players, 'c', 'Pozor', 0, ''), null, 'do cudzieho tímu sa písať nedá');
});

test('chat: neprečítané sa rátajú zvlášť pre tím a pre všetkých', () => {
  let chat = say(say(say([], 'a', 'Ahoj'), 'a', 'Dajme B', 0), 'a', 'Určite', 0);
  chat = append(chat, news(players, 'c', 'away')!);
  assert.equal(unread(chat, null, 'b', {}), 1);
  assert.equal(unread(chat, 0, 'b', {}), 2);
  assert.equal(unread(chat, 0, 'b', { 0: 2 }), 1);
  assert.equal(unread(chat, 0, 'a', {}), 0, 'vlastné správy nie sú nové');
});

test('chat: text sa očistí a prázdny sa nepošle', () => {
  assert.equal(spoken(players, 'a', '  \n ', null, ''), null);
  assert.equal(spoken(players, 'a', undefined, null, ''), null);
  assert.equal(spoken(players, 'a', ' a \n b ', null, '')!.text, 'a b');
  assert.equal(spoken(players, 'a', 'x'.repeat(500), null, '')!.text.length, CHAT_LENGTH);
  assert.equal(spoken(players, 'c', 'Áno', null, '')!.name, 'Zora a Ivo');
  assert.equal(spoken(players, 'tv', 'Áno', null, 'Hostiteľ')!.name, 'Hostiteľ');
});

test('chat: oznamy o odpojení sú len o hráčoch', () => {
  assert.equal(news(players, 'b', 'away')!.text, 'Jan je mimo hry');
  assert.equal(news(players, 'c', 'back')!.text, 'Zora a Ivo sú späť');
  assert.equal(news(players, 'tv', 'left'), null);
});

test('chat: opakovaný obraz správy nezdvojí a po reštarte hostiteľa začne odznova', () => {
  const host = say(say(say([], 'a', '1'), 'b', '2'), 'c', '3');
  const mine = merge([], host.slice(0, 2));
  assert.equal(merge(mine, host.slice(0, 2)), mine);
  assert.deepEqual(merge(mine, host.slice(1)).map((x) => x.text), ['1', '2', '3']);
  assert.deepEqual(merge(host, say([], 'a', 'nová')).map((x) => x.text), ['nová']);
});
