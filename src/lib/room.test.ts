import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_LENGTH, cleanCode, randomId, secrets } from './room.ts';

test('správu otvorí len ten, kto má rovnaký kód', async () => {
  const [a, b, c] = await Promise.all([secrets('ABC234'), secrets('ABC234'), secrets('ABC235')]);
  const message = { t: 's', name: 'Dedko Štefan' };
  const sealed = a.seal(message);
  assert.deepEqual(b.open(sealed), message);
  assert.throws(() => c.open(sealed));
  assert.equal(a.channel, b.channel);
  assert.notEqual(a.channel, c.channel);
  assert.notEqual(a.seal(message), sealed, 'rovnaká správa vyzerá zakaždým inak');
});

test('kódy hry', () => {
  assert.match(randomId(CODE_LENGTH), /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(cleanCode(' ab-c 234x'), 'ABC234');
});
