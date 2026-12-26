import slovak from '../data/questions.json';
import opentdb from '../data/opentdb.json';
import {
  MAX_TEAM, act, activeSide, createMatch, drawContent, tick, viewOf,
  type Action, type Difficulty, type Format, type Match, type Player, type Question, type Side, type View,
} from './engine.ts';
import { CODE_LENGTH, Room, cleanCode, randomId } from './room.ts';
import { save, saved } from './storage.svelte.ts';

// Hostiteľ drží celý zápas a rozhoduje. Ostatní posielajú akcie a dostávajú obraz hry.

export interface Lobby { players: Player[]; difficulty: Difficulty; format: Format }
type LobbyOp =
  | { op: 'add'; id: string; name: string; side: Side; dyslexic: boolean }
  | { op: 'dyslexic'; id: string; value: boolean }
  | { op: 'remove'; id: string };
type Request = { t: 'lobby'; op: LobbyOp } | { t: 'act'; match: string; step: number; action: Action } | { t: 'ping' } | { t: 'bye' };
type ToHost = Request & { device: string; id: string };
type ToClients =
  | { t: 's'; epoch: number; seq: number; lobby: Lobby; view: View | null; online: string[]; acks: string[] }
  | { t: 'end' };

const RESUME = 'duel:room';
const HEARTBEAT = 2500;
const OFFLINE_AFTER = 13_000;
const HOST_LOST_AFTER = 9000;

interface Resume { role: 'local' | 'host' | 'client'; code: string; device: string; lobby?: Lobby; match?: Match | null }

const emptyLobby = (): Lobby => ({ players: [], difficulty: saved.difficulty, format: saved.format });

class Session {
  mode = $state<'none' | 'local' | 'host' | 'client'>('none');
  code = $state('');
  lobby = $state<Lobby>(emptyLobby());
  view = $state.raw<View | null>(null);
  /** Čas prijatia obrazu, od neho si zariadenie samo odpočítava. */
  receivedAt = 0;
  link = $state<'connecting' | 'online' | 'lost' | 'missing' | 'ended'>('connecting');
  online = $state<string[]>([]);
  /** Krok, na ktorý už toto zariadenie odpovedalo a čaká na potvrdenie. */
  pending = $state('');
  device = randomId();

  #match: Match | null = null;
  #paused = false;
  #room: Room | null = null;
  #connected = false;
  #timer: ReturnType<typeof setInterval> | undefined;
  #lastTick = 0;
  #lastSent = 0;
  #published = '';
  #epoch = 0;
  #seq = 0;
  #seen = new Map<string, number>();
  #acks: string[] = [];
  #hostSeen = 0;
  #openedAt = 0;
  #outbox: { message: ToHost; tries: number; sentAt: number }[] = [];
  #lock: WakeLockSentinel | null = null;

  get isHost() { return this.mode === 'host' || this.mode === 'local'; }
  get isOnline() { return this.mode === 'host' || this.mode === 'client'; }

  /** Môže toto zariadenie hrať za daný tím? */
  mine(side: Side | null): boolean {
    if (side === null) return false;
    return this.mode === 'local' || !!this.view?.players.some((p) => p.side === side && p.device === this.device);
  }

  // ---------- začiatok a koniec ----------

  startLocal(resume?: Resume) {
    this.#reset('local');
    if (resume) {
      this.#resume(resume);
      this.#publish();
      return;
    }
    saved.teams.forEach((team, side) => team.forEach((p) => this.addPlayer(p.name, side as Side, p.dyslexic)));
  }

  host(resume?: Resume) {
    this.#reset('host');
    this.code = resume?.code ?? randomId(CODE_LENGTH);
    if (resume) {
      this.#resume(resume);
    }
    this.#epoch = Date.now();
    this.#connect('host');
    this.#publish();
  }

  #resume(resume: Resume) {
    this.device = resume.device;
    this.lobby = resume.lobby ?? emptyLobby();
    this.#match = resume.match ?? null;
    // Po obnovení stránky hra počká, kým ju hostiteľ znova spustí.
    this.#paused = !!this.#match && this.#match.phase !== 'done';
  }

  join(code: string, resume?: Resume) {
    this.#reset('client');
    this.code = cleanCode(code);
    if (resume) this.device = resume.device;
    this.#connect('client');
    this.#remember();
  }

  /** Po obnovení stránky sa vráti do rozohranej hry. */
  restore(): boolean {
    const fromLink = cleanCode(location.hash.slice(1));
    let resume: Resume | null = null;
    try {
      resume = JSON.parse(sessionStorage.getItem(RESUME) ?? 'null');
    } catch { /* poškodený záznam sa ignoruje */ }
    if (resume && (!fromLink || fromLink === resume.code)) {
      if (resume.role === 'host') this.host(resume);
      else if (resume.role === 'local') this.startLocal(resume);
      else this.join(resume.code, resume);
      return true;
    }
    if (fromLink.length === CODE_LENGTH) {
      this.join(fromLink);
      return true;
    }
    return false;
  }

  leave() {
    if (this.mode === 'host') this.#room?.send({ t: 'end' } satisfies ToClients);
    if (this.mode === 'client') this.#room?.send({ t: 'bye', device: this.device, id: randomId() } satisfies ToHost);
    try { sessionStorage.removeItem(RESUME); } catch { /* nič na zmazanie */ }
    history.replaceState(null, '', location.pathname + location.search);
    this.#reset('none');
  }

  #reset(mode: Session['mode']) {
    clearInterval(this.#timer);
    this.#room?.close();
    this.#room = null;
    this.#connected = false;
    this.mode = mode;
    this.code = '';
    this.lobby = emptyLobby();
    this.view = null;
    this.link = 'connecting';
    this.online = [];
    this.pending = '';
    this.device = randomId();
    this.#match = null;
    this.#paused = false;
    this.#published = '';
    this.#epoch = 0;
    this.#seq = 0;
    this.#seen.clear();
    this.#acks = [];
    this.#outbox = [];
    this.#openedAt = this.#lastTick = performance.now();
    this.#hostSeen = 0;
    if (mode !== 'none') this.#timer = setInterval(() => this.#loop(), 100);
    void this.keepAwake();
  }

  #connect(role: 'host' | 'client') {
    const room = new Room();
    this.#room = room;
    room.open(
      this.code, role,
      (message) => {
        if (this.#room !== room) return;
        if (role === 'host') this.#fromClient(message);
        else this.#fromHost(message);
      },
      (connected) => {
        if (this.#room !== room) return;
        this.#connected = connected;
        if (role === 'host') {
          this.link = connected ? 'online' : 'lost';
          if (connected) this.#publish();
        } else if (connected) this.#ping();
      },
    ).catch(() => {
      if (this.#room === room) this.link = 'lost';
    });
  }

  /** Počas hry nenechá displej zhasnúť, inak by sa mobil odpojil. */
  async keepAwake() {
    try {
      if (this.mode === 'none') {
        await this.#lock?.release();
        this.#lock = null;
      } else if (document.visibilityState === 'visible' && (!this.#lock || this.#lock.released)) {
        this.#lock = await navigator.wakeLock.request('screen');
      }
    } catch { /* prehliadač to nepodporuje */ }
  }

  /** Volá sa po návrate do aplikácie. */
  wake() {
    if (this.mode === 'none') return;
    void this.keepAwake();
    if (this.mode === 'client') this.#ping();
  }

  // ---------- hala ----------

  addPlayer(name: string, side: Side, dyslexic = false) {
    const clean = name.trim().slice(0, 14);
    if (clean) this.#lobbyOp({ op: 'add', id: randomId(), name: clean, side, dyslexic });
  }

  setDyslexic(id: string, value: boolean) {
    this.#lobbyOp({ op: 'dyslexic', id, value });
  }

  removePlayer(id: string) {
    this.#lobbyOp({ op: 'remove', id });
  }

  configure(settings: Partial<Pick<Lobby, 'difficulty' | 'format'>>) {
    Object.assign(this.lobby, settings);
    Object.assign(saved, settings);
    save();
    this.#publish();
  }

  #lobbyOp(op: LobbyOp) {
    if (this.mode === 'client') this.#request({ t: 'lobby', op });
    else this.#applyLobby(op, this.device);
  }

  #applyLobby(op: LobbyOp, device: string) {
    if (this.#match) return;
    const { players } = this.lobby;
    if (op.op === 'add') {
      const name = String(op.name).trim().slice(0, 14);
      if (!name || (op.side !== 0 && op.side !== 1) || players.some((p) => p.id === op.id)) return;
      if (players.filter((p) => p.side === op.side).length >= MAX_TEAM) return;
      players.push({ id: String(op.id), name, side: op.side, device, dyslexic: op.dyslexic === true });
    } else {
      const found = players.find((p) => p.id === op.id);
      if (!found || (found.device !== device && device !== this.device)) return;
      if (op.op === 'dyslexic') found.dyslexic = op.value === true;
      else this.lobby.players = players.filter((p) => p !== found);
    }
    this.#publish();
  }

  // ---------- zápas ----------

  /** Spustí zápas. Vráti text chyby, ak sa nedá. */
  begin(): string {
    if (!this.isHost) return '';
    const players = $state.snapshot(this.lobby.players);
    if (this.mode === 'local') {
      saved.teams = [0, 1].map((s) =>
        players.filter((p) => p.side === s).map(({ name, dyslexic }) => ({ name, dyslexic }))) as typeof saved.teams;
      save();
    }
    const all = [...(slovak as Question[]), ...(opentdb as Question[]), ...$state.snapshot(saved.own)];
    try {
      const content = drawContent(all, this.lobby.difficulty, this.lobby.format, new Set(saved.used), new Set(saved.retired));
      this.#match = createMatch(randomId(), players, content, Math.random() < 0.5 ? 0 : 1);
    } catch {
      return 'Na zápas je málo otázok. Vráť vyradené v časti Vlastné otázky.';
    }
    this.#paused = false;
    this.#publish();
    return '';
  }

  toLobby() {
    this.#match = null;
    this.#paused = false;
    this.#publish();
  }

  setPaused(paused: boolean) {
    if (!this.isHost || !this.#match) return;
    this.#paused = paused;
    this.#publish();
  }

  act(action: Action) {
    const v = this.view;
    if (!v || v.paused) return;
    const key = `${v.id}:${v.step}`;
    if (this.pending === key) return;
    if (action.type === 'next' ? !this.isHost : !this.mine(v.active)) return;
    if (this.mode === 'client') {
      this.pending = key;
      this.#request({ t: 'act', match: v.id, step: v.step, action });
    } else this.#applyAction(action, this.device, v.id, v.step);
  }

  #applyAction(action: Action, device: string, match: string, step: number) {
    const m = this.#match;
    if (!m || this.#paused || m.id !== match || m.step !== step) return;
    if (this.mode !== 'local') {
      const side = activeSide(m);
      const allowed = action.type === 'next'
        ? device === this.device
        : m.players.some((p) => p.side === side && p.device === device);
      if (!allowed) return;
    }
    if (act(m, action)) this.#publish();
  }

  #loop() {
    const now = performance.now();
    const dt = (now - this.#lastTick) / 1000;
    this.#lastTick = now;
    if (this.mode === 'client') return this.#clientLoop(now);

    if (this.mode === 'host') {
      const online = [this.device, ...[...this.#seen].filter(([, at]) => now - at < OFFLINE_AFTER).map(([d]) => d)];
      if (online.join() !== this.online.join()) {
        this.online = online;
        this.#lastSent = 0;
      }
    }
    const m = this.#match;
    if (m && !this.#paused) {
      const side = activeSide(m);
      const remote = this.mode === 'host' && m.players.some((p) => p.side === side && p.device !== this.device);
      // Strop zastaví čas, keď je hra na pozadí alebo zariadenie zaspalo.
      tick(m, Math.min(dt, this.mode === 'local' ? 0.25 : 1.5), remote ? 1 : 0);
    }
    if (`${m?.id}:${m?.step}` !== this.#published || now - this.#lastSent > HEARTBEAT) this.#publish();
  }

  /** Obnoví vlastný obraz hry a pošle ho ostatným. */
  #publish() {
    const m = this.#match;
    const now = performance.now();
    this.#published = `${m?.id}:${m?.step}`;
    this.#lastSent = now;
    // Kópia, lebo zápas sa mení na mieste.
    this.view = m && structuredClone(viewOf(m, this.#paused));
    this.receivedAt = now;
    if (m?.question && m.phase !== 'stake' && !saved.used.includes(m.question.id)) {
      saved.used.push(m.question.id);
      save();
    }
    this.#remember();
    if (this.mode !== 'host') return;
    this.#room?.send({
      t: 's', epoch: this.#epoch, seq: ++this.#seq, lobby: $state.snapshot(this.lobby),
      view: this.view, online: $state.snapshot(this.online), acks: this.#acks,
    } satisfies ToClients);
  }

  #remember() {
    const base = { code: this.code, device: this.device };
    const data: Resume = this.mode === 'client'
      ? { role: 'client', ...base }
      : { role: this.mode === 'host' ? 'host' : 'local', ...base, lobby: $state.snapshot(this.lobby), match: this.#match };
    try { sessionStorage.setItem(RESUME, JSON.stringify(data)); } catch { /* bez obnovenia sa hrá ďalej */ }
  }

  #fromClient(message: ToHost) {
    if (typeof message?.device !== 'string') return;
    if (message.t === 'bye') {
      this.#seen.delete(message.device);
      if (!this.#match) this.lobby.players = this.lobby.players.filter((p) => p.device !== message.device);
      this.#publish();
      return;
    }
    const known = this.#seen.has(message.device);
    this.#seen.set(message.device, performance.now());
    if (message.t === 'ping') {
      if (!known) this.#publish();
      return;
    }
    if (this.#acks.includes(message.id)) return;
    this.#acks = [...this.#acks, message.id].slice(-24);
    if (message.t === 'lobby') this.#applyLobby(message.op, message.device);
    if (message.t === 'act') this.#applyAction(message.action, message.device, message.match, message.step);
    this.#publish();
  }

  // ---------- pripojené zariadenie ----------

  #request(request: Request) {
    const message: ToHost = { ...request, device: this.device, id: randomId() };
    this.#outbox.push({ message, tries: 1, sentAt: performance.now() });
    this.#room?.send(message);
  }

  #ping() {
    this.#lastSent = performance.now();
    this.#room?.send({ t: 'ping', device: this.device, id: '' } satisfies ToHost);
  }

  #clientLoop(now: number) {
    if (this.link === 'ended') return;
    if (now - this.#lastSent > (this.#hostSeen ? 4000 : 1500)) this.#ping();
    // Kým hostiteľ akciu nepotvrdí, posiela sa znova.
    for (const item of this.#outbox) {
      if (now - item.sentAt < 1000) continue;
      item.sentAt = now;
      item.tries += 1;
      this.#room?.send(item.message);
    }
    if (this.#outbox.some((x) => x.tries > 8)) {
      this.#outbox = this.#outbox.filter((x) => x.tries <= 8);
      this.pending = '';
    }
    if (!this.#hostSeen) {
      if (now - this.#openedAt > 12_000) this.link = this.#connected ? 'missing' : 'lost';
    } else this.link = now - this.#hostSeen > HOST_LOST_AFTER ? 'lost' : 'online';
  }

  #fromHost(message: ToClients) {
    if (message.t === 'end') {
      this.link = 'ended';
      try { sessionStorage.removeItem(RESUME); } catch { /* nič na zmazanie */ }
      return;
    }
    if (message.t !== 's') return;
    if (message.epoch < this.#epoch || (message.epoch === this.#epoch && message.seq <= this.#seq)) return;
    this.#epoch = message.epoch;
    this.#seq = message.seq;
    this.#hostSeen = this.receivedAt = performance.now();
    this.link = 'online';
    this.lobby = message.lobby;
    this.online = message.online;
    this.view = message.view;
    this.#outbox = this.#outbox.filter((x) => !message.acks.includes(x.message.id));
  }
}

export const session = new Session();
