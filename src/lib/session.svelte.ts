import {
  MAX_TEAM, act, activeSide, createMatch, devicesOf, drawContent, tally, tick, viewOf, vote,
  type Action, type Choice, type Difficulty, type Format, type Match, type Player, type Side, type View,
} from './engine.ts';
import { CHAT_SENT, append, merge, news, spoken, type Note } from './chat.ts';
import { bank } from './questions.ts';
import { CODE_LENGTH, Room, cleanCode, randomId } from './room.ts';
import { save, saved } from './storage.svelte.ts';

// Hostiteľ drží celý zápas a rozhoduje. Ostatní posielajú akcie a dostávajú obraz hry.

export interface Lobby { players: Player[]; difficulty: Difficulty; format: Format }
type LobbyOp =
  | { op: 'add'; id: string; name: string; side: Side; dyslexic: boolean }
  | { op: 'dyslexic'; id: string; value: boolean }
  | { op: 'remove'; id: string }
  /** Hráč sa vrátil z iného zariadenia a hlási sa k svojmu menu. */
  | { op: 'claim'; id: string };
/** `at` zoradí hlasy, ktoré sa po ceste predbehli. */
type Request = { t: 'lobby'; op: LobbyOp } | { t: 'act'; match: string; step: number; action: Action | { type: 'unvote' }; at?: number } | { t: 'say'; text: string; to: Side | null } | { t: 'ping' } | { t: 'away' } | { t: 'bye' };
type ToHost = Request & { device: string; id: string };
type ToClients =
  | { t: 's'; epoch: number; seq: number; lobby: Lobby; view: View | null; online: string[]; acks: string[]; chat: Note[] }
  | { t: 'end' };

const RESUME = 'duel:room';
/** Posledná online hra. Prežije aj zatvorenie aplikácie, aby sa do nej dalo vrátiť. */
const LAST = 'duel:last';
const LAST_VALID = 6 * 3600_000;
const HEARTBEAT = 2500;
const PING_EVERY = 2000;
const OFFLINE_AFTER = 8000;
/** Kto na chvíľu prepne aplikáciu, ešte sa neráta ako odpojený. */
const AWAY_AFTER = 3000;
const HOST_LOST_AFTER = 9000;
const RECONNECT_EVERY = 8000;
/** Po takom dlhom zhasnutí displeja sa spojeniu už neverí. */
const SLEPT = 4000;

interface Resume { role: 'local' | 'host' | 'client'; code: string; device: string; lobby?: Lobby; match?: Match | null; chat?: Note[] }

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
  /** Vlastný hlas, ktorý hostiteľ ešte nepotvrdil. */
  #cast = $state.raw<{ id: string; key: string; choice: Choice | null } | null>(null);
  device = randomId();
  /** Hra, z ktorej toto zariadenie odišlo a môže sa do nej vrátiť. */
  back = $state.raw<Resume | null>(null);
  /** Pripojil sa uprostred duelu a ešte nepovedal, za koho hrá. */
  guest = $state(false);

  chat = $state.raw<Note[]>([]);
  chatOpen = $state(false);
  /** Číslo poslednej prečítanej správy v každom rozhovore. */
  chatRead = $state.raw<Record<string, number>>({});
  /** Číslo poslednej správy spred príchodu do hry. */
  chatStart = 0;
  /** Hostiteľ so staršou verziou chat nepozná. */
  hasChat = $state(false);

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
  #votedAt = new Map<string, number>();
  /** Zariadenia, o ktorých sa už oznámilo, že sú preč. */
  #gone = new Set<string>();
  #hostSeen = 0;
  #openedAt = 0;
  #connectedAt = 0;
  #hiddenAt = 0;
  /** Uvoľní zámok, ktorý ostatným kartám hovorí, že táto hra je otvorená. */
  #release = () => {};
  #outbox: { message: ToHost; tries: number; sentAt: number }[] = [];
  #lock: WakeLockSentinel | null = null;

  get players(): Player[] { return this.view?.players ?? this.lobby.players; }
  get isHost() { return this.mode === 'host' || this.mode === 'local'; }
  get isOnline() { return this.mode === 'host' || this.mode === 'client'; }

  /** Môže toto zariadenie hrať za daný tím? */
  mine(side: Side | null): boolean {
    if (side === null) return false;
    return this.mode === 'local' || !!this.view?.players.some((p) => p.side === side && p.device === this.device);
  }

  /** Tím na rade hrá z viacerých zariadení, takže o svojom kroku hlasuje. */
  get voting(): boolean {
    // Hostiteľ so staršou verziou hlasy neposiela, ten berie prvú voľbu.
    return this.isOnline && !!this.view?.votes && devicesOf(this.view.players, this.view.active).length > 1;
  }

  /** Hlas tohto zariadenia v aktuálnom kroku. */
  get myVote(): Choice | null {
    const v = this.view;
    if (!v) return null;
    return this.#cast?.key === `${v.id}:${v.step}` ? this.#cast.choice : v.votes[this.device] ?? null;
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
    // Zápas uložený staršou verziou hlasy nemá.
    if (this.#match) this.#match.votes ??= {};
    this.chat = resume.chat ?? [];
    this.#skipChat();
    // Kým sa ostatní ozvú, ráta sa s nimi, aby za tím nerozhodol jediný hlas.
    for (const p of this.lobby.players) if (p.device !== this.device) this.#seen.set(p.device, performance.now());
    // Po obnovení stránky hra počká, kým ju hostiteľ znova spustí.
    this.#paused = !!this.#match && this.#match.phase !== 'done';
  }

  join(code: string, resume?: Resume) {
    code = cleanCode(code);
    // Do vlastnej hry sa vráti ako predtým, hostiteľ aj s celým zápasom.
    if (!resume && this.back?.code === code) {
      if (this.back.role === 'host') return this.host(this.back);
      resume = this.back;
    }
    this.#reset('client');
    this.code = code;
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
    void this.#findBack().then(() => {
      if (this.mode === 'none' && fromLink.length === CODE_LENGTH) this.join(fromLink);
    });
    return false;
  }

  /** Nájde poslednú hru, ak ju práve nemá otvorenú iná karta. */
  async #findBack() {
    try {
      const last: (Resume & { at: number }) | null = JSON.parse(localStorage.getItem(LAST) ?? 'null');
      if (!last || Date.now() - last.at > LAST_VALID) return;
      const locks = await navigator.locks?.query();
      if (!locks?.held?.some((lock) => lock.name === `duel:${last.code}`)) this.back = last;
    } catch { /* bez návratu sa dá pripojiť kódom */ }
  }

  /** Drží zámok na hru, kým je v tejto karte otvorená. */
  #hold() {
    this.#release();
    const closed = new Promise<void>((resolve) => (this.#release = resolve));
    void navigator.locks?.request(`duel:${this.code}`, { ifAvailable: true }, () => closed);
  }

  leave() {
    if (this.mode === 'host') this.#room?.send({ t: 'end' } satisfies ToClients);
    if (this.mode === 'client') this.#room?.send({ t: 'bye', device: this.device, id: randomId() } satisfies ToHost);
    if (this.isOnline) this.back = this.#snapshot();
    try { sessionStorage.removeItem(RESUME); } catch { /* nič na zmazanie */ }
    history.replaceState(null, '', location.pathname + location.search);
    this.#reset('none');
  }

  #reset(mode: Session['mode']) {
    clearInterval(this.#timer);
    this.#release();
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
    this.#cast = null;
    this.#votedAt.clear();
    this.#gone.clear();
    this.chat = [];
    this.chatOpen = false;
    this.chatRead = {};
    this.chatStart = 0;
    this.hasChat = mode === 'host';
    this.guest = false;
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

  /** Zahodí spojenie, ktoré mohlo potichu zomrieť, a otvorí nové. */
  #reconnect() {
    if (this.mode === 'host' || this.mode === 'client') this.#connect(this.mode);
  }

  #connect(role: 'host' | 'client') {
    if (!this.#room) this.#hold();
    this.#room?.close();
    this.#connected = false;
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
        if (connected && !this.#connected) this.#connectedAt = performance.now();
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
    if (this.#hiddenAt && performance.now() - this.#hiddenAt > SLEPT) this.#reconnect();
    else if (this.mode === 'client') this.#ping();
    this.#hiddenAt = 0;
  }

  /** Aplikácia ide na pozadie alebo zhasol displej. */
  sleep() {
    this.#hiddenAt = performance.now();
    if (this.mode === 'client') this.#room?.send({ t: 'away', device: this.device, id: '' } satisfies ToHost);
  }

  /** Zariadenie je znova na internete. */
  network() {
    this.#reconnect();
  }

  // ---------- chat ----------

  /** Pošle správu všetkým, alebo len jednému tímu. */
  say(text: string, to: Side | null) {
    if (this.mode === 'client') this.#request({ t: 'say', text, to });
    else this.#hear(this.device, text, to);
  }

  /** Doterajšie správy neohlási ako nové. */
  #skipChat() {
    const n = (this.chatStart = this.chat.at(-1)?.n ?? 0);
    this.chatRead = { null: n, 0: n, 1: n };
  }

  #hear(device: string, text: unknown, to: unknown) {
    this.#note(spoken(this.players, device, text, to, device === this.device ? 'Hostiteľ' : 'Divák'));
  }

  #note(note: Omit<Note, 'n'> | null) {
    if (!note || this.mode !== 'host') return;
    this.chat = append(this.chat, note);
    this.#publish();
  }

  // ---------- hala ----------

  addPlayer(name: string, side: Side, dyslexic = false) {
    const clean = name.trim().slice(0, 14);
    if (clean) this.#lobbyOp({ op: 'add', id: randomId(), name: clean, side, dyslexic });
  }

  setDyslexic(id: string, value: boolean) {
    this.#lobbyOp({ op: 'dyslexic', id, value });
  }

  /** Prevezme hráča, ktorého zariadenie sa odpojilo. */
  claim(id: string) {
    this.#lobbyOp({ op: 'claim', id });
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
    if (op.op === 'claim') {
      // Zápas má vlastnú kópiu hráčov, zmeniť treba obe.
      for (const p of [...this.lobby.players, ...(this.#match?.players ?? [])]) {
        if (p.id === op.id && !this.online.includes(p.device)) p.device = device;
      }
      this.#publish();
      if (this.players.some((p) => p.id === op.id && p.device === device)) this.#note(news(this.players, device, 'back'));
      return;
    }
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
    const all = [...bank, ...$state.snapshot(saved.own)];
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

  /** Potvrdí hlas za tím, `null` ho stiahne. */
  vote(choice: Choice | null) {
    const v = this.view;
    if (!v || v.paused || !this.voting || !this.mine(v.active)) return;
    const action = choice ?? { type: 'unvote' as const };
    if (this.mode === 'host') return this.#applyAction(action, this.device, v.id, v.step);
    const at = Math.max(Date.now(), (this.#votedAt.get(this.device) ?? 0) + 1);
    this.#votedAt.set(this.device, at);
    // Platí len posledný hlas, starší sa už doručovať nemusí.
    this.#outbox = this.#outbox.filter((x) => x.message.t !== 'act');
    const id = this.#request({ t: 'act', match: v.id, step: v.step, action, at });
    this.#cast = { id, key: `${v.id}:${v.step}`, choice };
  }

  #applyAction(action: Action | { type: 'unvote' }, device: string, match: string, step: number, at = 0) {
    const m = this.#match;
    if (!m || this.#paused || m.id !== match || m.step !== step) return;
    if (this.mode !== 'local') {
      const side = activeSide(m);
      const allowed = action.type === 'next'
        ? device === this.device
        : m.players.some((p) => p.side === side && p.device === device);
      if (!allowed) return;
      if (action.type !== 'next' && action.type !== 'start' && devicesOf(m.players, side).length > 1) {
        if (at < (this.#votedAt.get(device) ?? 0)) return;
        this.#votedAt.set(device, at);
        vote(m, device, action.type === 'unvote' ? null : action);
        this.#publish();
        return;
      }
    }
    if (action.type !== 'unvote' && act(m, action)) this.#publish();
  }

  #loop() {
    const now = performance.now();
    const dt = (now - this.#lastTick) / 1000;
    this.#lastTick = now;
    if (this.mode === 'client') return this.#clientLoop(now);

    if (this.mode === 'host') {
      const online = [this.device, ...[...this.#seen].filter(([, at]) => now - at < OFFLINE_AFTER).map(([d]) => d)];
      if (online.join() !== this.online.join()) {
        const before = this.online;
        this.online = online;
        this.#lastSent = 0;
        for (const d of before) {
          if (online.includes(d) || this.#gone.has(d)) continue;
          this.#gone.add(d);
          this.#note(news(this.players, d, 'away'));
        }
        for (const d of online) if (this.#gone.delete(d)) this.#note(news(this.players, d, 'back'));
      }
    }
    const m = this.#match;
    if (m && !this.#paused) {
      const side = activeSide(m);
      // Na odpojených sa nečaká, inak by tím zablokovali.
      if (this.mode === 'host') tally(m, devicesOf(m.players, side).filter((d) => this.online.includes(d)));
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
    if (m?.question && m.phase !== 'stake' && m.phase !== 'staked' && !saved.used.includes(m.question.id)) {
      saved.used.push(m.question.id);
      save();
    }
    this.#remember();
    if (this.mode !== 'host') return;
    this.#room?.send({
      t: 's', epoch: this.#epoch, seq: ++this.#seq, lobby: $state.snapshot(this.lobby),
      view: this.view, online: $state.snapshot(this.online), acks: this.#acks,
      chat: this.chat.slice(-CHAT_SENT),
    } satisfies ToClients);
  }

  #snapshot(): Resume {
    const base = { code: this.code, device: this.device };
    return this.mode === 'client'
      ? { role: 'client', ...base }
      : { role: this.mode === 'host' ? 'host' : 'local', ...base, lobby: $state.snapshot(this.lobby), match: this.#match, chat: this.chat.slice(-CHAT_SENT) };
  }

  #remember() {
    const data = this.#snapshot();
    try {
      sessionStorage.setItem(RESUME, JSON.stringify(data));
      if (this.isOnline) localStorage.setItem(LAST, JSON.stringify({ ...data, at: Date.now() }));
    } catch { /* bez obnovenia sa hrá ďalej */ }
  }

  #fromClient(message: ToHost) {
    if (typeof message?.device !== 'string') return;
    if (message.t === 'bye') {
      this.#seen.delete(message.device);
      this.#gone.add(message.device);
      this.online = this.online.filter((d) => d !== message.device);
      this.#note(news(this.players, message.device, 'left'));
      if (!this.#match) this.lobby.players = this.lobby.players.filter((p) => p.device !== message.device);
      this.#publish();
      return;
    }
    if (message.t === 'away') {
      this.#seen.set(message.device, performance.now() - OFFLINE_AFTER + AWAY_AFTER);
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
    if (message.t === 'act') this.#applyAction(message.action, message.device, message.match, message.step, message.at);
    if (message.t === 'say') this.#hear(message.device, message.text, message.to);
    this.#publish();
  }

  // ---------- pripojené zariadenie ----------

  #request(request: Request): string {
    const message: ToHost = { ...request, device: this.device, id: randomId() };
    this.#outbox.push({ message, tries: 1, sentAt: performance.now() });
    this.#room?.send(message);
    return message.id;
  }

  #ping() {
    this.#lastSent = performance.now();
    this.#room?.send({ t: 'ping', device: this.device, id: '' } satisfies ToHost);
  }

  #clientLoop(now: number) {
    // Na pozadí sa neozýva, aby hostiteľ vedel, že s ním tím nemá rátať.
    if (this.link === 'ended' || this.#hiddenAt) return;
    // Hostiteľ sa ozýva každé 2,5 sekundy. Keď mlčí dlho, spojenie môže byť mŕtve, aj keď vyzerá otvorené.
    const silent = now - Math.max(this.#hostSeen, this.#connectedAt);
    if (this.#connected && silent > RECONNECT_EVERY) this.#reconnect();
    if (now - this.#lastSent > (this.#hostSeen ? PING_EVERY : 1500)) this.#ping();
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
      this.#cast = null;
    }
    if (!this.#hostSeen) {
      if (now - this.#openedAt > 12_000) this.link = this.#connected || this.link === 'missing' ? 'missing' : 'lost';
    } else this.link = now - this.#hostSeen > HOST_LOST_AFTER ? 'lost' : 'online';
  }

  #fromHost(message: ToClients) {
    if (message.t === 'end') {
      this.link = 'ended';
      try { sessionStorage.removeItem(RESUME); } catch { /* nič na zmazanie */ }
      return;
    }
    if (message.t !== 's') return;
    const first = !this.#epoch;
    if (message.epoch < this.#epoch || (message.epoch === this.#epoch && message.seq <= this.#seq)) return;
    this.#epoch = message.epoch;
    this.#seq = message.seq;
    this.#hostSeen = this.receivedAt = performance.now();
    // Hostiteľ hru zatvoril a vrátil sa do nej.
    if (this.link === 'ended') this.#remember();
    this.link = 'online';
    this.lobby = message.lobby;
    this.online = message.online;
    this.view = message.view;
    if (this.#cast && message.acks.includes(this.#cast.id)) this.#cast = null;
    if (message.chat) {
      this.hasChat = true;
      this.chat = merge(this.chat, message.chat);
      // Čo sa písalo pred príchodom, sa neoznamuje ako nové.
      if (first) this.#skipChat();
    }
    const plays = message.view?.players.some((p) => p.device === this.device);
    if (first) this.guest = !!message.view && !plays;
    else if (plays || !message.view) this.guest = false;
    this.#outbox = this.#outbox.filter((x) => !message.acks.includes(x.message.id));
  }
}

export const session = new Session();
