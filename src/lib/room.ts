import type { MqttClient } from 'mqtt';
import { bytesToUtf8, managedNonce, utf8ToBytes } from '@noble/ciphers/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';

/**
 * Prepojenie zariadení cez verejné MQTT služby. Správy idú cez všetky naraz,
 * takže výpadok jednej hru nepreruší. Obsah je šifrovaný kľúčom z kódu hry,
 * služba vidí len náhodný názov kanála a zašifrované dáta.
 */
export const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

// Bez znakov, ktoré sa ľahko pomýlia (0/O, 1/I/L).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function randomId(length = 10): string {
  let out = '';
  while (out.length < length) {
    // Odmietnutie zvyšku drží rovnakú pravdepodobnosť všetkých znakov.
    for (const n of crypto.getRandomValues(new Uint8Array(length))) {
      if (n < 248 && out.length < length) out += ALPHABET[n % 31];
    }
  }
  return out;
}

export const cleanCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Kanál a šifra odvodené z kódu. Pomalé odvodenie bráni hádaniu kódov. */
export async function secrets(code: string) {
  const bytes = await scryptAsync(utf8ToBytes(code), utf8ToBytes('duel-rodinny-kviz-v1'), { N: 2 ** 14, r: 8, p: 1, dkLen: 48 });
  const cipher = managedNonce(xchacha20poly1305)(bytes.slice(0, 32));
  return {
    channel: Array.from(bytes.slice(32), (b) => b.toString(16).padStart(2, '0')).join(''),
    seal: (message: unknown) => toBase64(cipher.encrypt(utf8ToBytes(JSON.stringify(message)))),
    open: (text: string): unknown => JSON.parse(bytesToUtf8(cipher.decrypt(fromBase64(text)))),
  };
}

/** Odvodenie je pomalé, pri obnove spojenia sa použije to isté. */
const derived = new Map<string, ReturnType<typeof secrets>>();
function secretsFor(code: string) {
  if (!derived.has(code)) derived.set(code, secrets(code));
  return derived.get(code)!;
}

export class Room {
  #clients: MqttClient[] = [];
  #seen = new Set<string>();
  #seal: (message: unknown) => string = () => '';
  #out = '';
  #closed = false;

  async open(code: string, role: 'host' | 'client', onmessage: (message: any) => void, onlink: (connected: boolean) => void) {
    const [{ default: mqtt }, { channel, seal, open }] = await Promise.all([import('mqtt'), secretsFor(code)]);
    if (this.#closed) return;
    const inbox = `duel-kviz/${channel}/${role === 'host' ? 'h' : 'c'}`;
    this.#out = `duel-kviz/${channel}/${role === 'host' ? 'c' : 'h'}`;
    this.#seal = seal;

    this.#clients = RELAYS.map((url) => {
      const client = mqtt.connect(url, { clientId: `duel_${randomId(14)}`, reconnectPeriod: 2500, connectTimeout: 8000, keepalive: 10 });
      const report = () => onlink(this.#clients.some((c) => c.connected));
      client.on('connect', () => client.subscribe(inbox, (error) => { if (!error) report(); }));
      client.on('close', report);
      // Znovu sa pripája samo, stav hlási udalosť close.
      client.on('error', () => {});
      client.on('message', (_topic, payload) => {
        const text = new TextDecoder().decode(payload);
        // Tá istá správa príde cez každú službu, stačí ju spracovať raz.
        const mark = text.slice(0, 32);
        if (this.#seen.has(mark)) return;
        this.#seen.add(mark);
        if (this.#seen.size > 500) this.#seen.delete(this.#seen.values().next().value!);
        let message: unknown;
        try {
          message = open(text);
        } catch {
          return; // Cudzia alebo poškodená správa.
        }
        onmessage(message);
      });
      return client;
    });
  }

  send(message: unknown) {
    const text = this.#clients.length ? this.#seal(message) : '';
    for (const client of this.#clients) if (client.connected) client.publish(this.#out, text);
  }

  close() {
    this.#closed = true;
    // Krátky odklad, aby stihla odísť posledná správa.
    const clients = this.#clients;
    setTimeout(() => clients.forEach((c) => c.end(true)), 400);
  }
}
