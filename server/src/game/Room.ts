import {
  addToCircle,
  buildTurnQueue,
  computeScores,
  DECK_SIZE,
  isActive,
  isValidOrder,
  MAX_PLAYERS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  reconstructCircle,
  removeFromCircle,
  type AnswerRecord,
  type CircleConflict,
  type DeckWord,
  type DeviceId,
  type ErrorCode,
  type GamePhase,
  type GameSettings,
  type GameStatePublic,
  type HandoffInfo,
  type HapticCue,
  type Player,
  type PlayerId,
  type RoomPublic,
  type RoomStatus,
  type RotationDirection,
  type RoundPublic,
  type Seating,
  type TiltProfile,
} from '@fronto/shared';
import { randomUUID } from 'node:crypto';
import type { WordBank } from '../words/index.js';

export class GameError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface Timings {
  countdownMs: number;
  roundSummaryMs: number;
  handoffArmMs: number;
  handoffReminderMs: number;
  handoffHostOptionsMs: number;
  confirmToPrepareMs: number;
  roundCloseGraceMs: number;
  offlineFlushWaitMs: number;
  disconnectGraceMs: number;
  yourTurnSoonMs: number;
  /** Multiplicateur appliqué à roundDurationSec (1 en prod, petit en test). */
  roundDurationScale: number;
  /** Tolérance pour accepter une réponse horodatée après endsAt. */
  answerToleranceMs: number;
}

export const DEFAULT_TIMINGS: Timings = {
  countdownMs: 3000,
  roundSummaryMs: 8000,
  handoffArmMs: 1200,
  handoffReminderMs: 20_000,
  handoffHostOptionsMs: 45_000,
  confirmToPrepareMs: 900,
  roundCloseGraceMs: 500,
  offlineFlushWaitMs: 10_000,
  disconnectGraceMs: 60_000,
  yourTurnSoonMs: 10_000,
  roundDurationScale: 1,
  answerToleranceMs: 250,
};

/** Interface de sortie (implémentée par la couche réseau). */
export interface RoomIO {
  changed(room: Room): void;
  haptic(room: Room, playerId: PlayerId, cue: HapticCue): void;
  kicked(room: Room, playerId: PlayerId): void;
  isConnected(room: Room, playerId: PlayerId): boolean;
  log(event: string, data?: Record<string, unknown>): void;
}

interface Round {
  id: string;
  index: number;
  guesserId: PlayerId;
  category: string;
  deck: DeckWord[];
  cursor: number;
  startsAt: number | null;
  endsAt: number | null;
  answers: AnswerRecord[];
  closed: boolean;
  waitingFlush: boolean;
}

interface Game {
  phase: GamePhase;
  pausedFrom?: GamePhase;
  pauseReason?: 'HOST' | 'TOTEM_OFFLINE' | 'NOT_ENOUGH_PLAYERS';
  holder: PlayerId;
  turnQueue: PlayerId[];
  turnIndex: number;
  round: Round | null;
  history: Round[];
  scores: Record<PlayerId, number>;
  handoff: HandoffInfo | null;
  summaryEndsAt: number | null;
  countdownEndsAt: number | null;
  roundCounter: number;
}

export interface Actor {
  playerId: PlayerId;
  deviceId: DeviceId;
}

const PRE_GAME: RoomStatus[] = ['LOBBY_OPEN', 'SEATING', 'CALIBRATING'];

export class Room {
  status: RoomStatus = 'LOBBY_OPEN';
  hostId: PlayerId = '';
  players: Player[] = [];
  seating: Seating = { order: [], direction: 'CLOCKWISE', confirmed: false };
  settings: GameSettings;
  game: Game | null = null;
  stateVersion = 0;
  readonly createdAt: number;
  lastActivityAt: number;
  seatingConflicts: CircleConflict[] = [];
  private readonly usedWords = new Set<string>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private disposed = false;

  constructor(
    readonly code: string,
    private readonly io: RoomIO,
    private readonly words: WordBank,
    private readonly t: Timings = DEFAULT_TIMINGS,
    private readonly now: () => number = Date.now,
    private readonly random: () => number = Math.random,
  ) {
    this.createdAt = now();
    this.lastActivityAt = this.createdAt;
    this.settings = {
      mode: 'RELAY',
      categories: words.categories().map((c) => c.id),
      roundDurationSec: 60,
      turnsPerPlayer: 1,
      showWordOnCompanions: true,
      allowContest: true,
      skipPenalty: 0,
      maxSkipsPerRound: null,
      totemDeviceId: '',
      firstPlayer: 'HOST',
    };
  }

  // ───────────────────────────── utilitaires ─────────────────────────────

  private changed() {
    if (this.disposed) return;
    this.stateVersion++;
    this.lastActivityAt = this.now();
    this.io.changed(this);
  }

  private setTimer(name: string, ms: number, fn: () => void) {
    this.clearTimer(name);
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name);
        if (this.disposed) return;
        try {
          fn();
        } catch (e) {
          this.io.log('timer_error', { name, err: String(e) });
        }
      }, Math.max(0, ms)),
    );
  }

  private clearTimer(name: string) {
    const h = this.timers.get(name);
    if (h) clearTimeout(h);
    this.timers.delete(name);
  }

  private clearPhaseTimers() {
    for (const k of [...this.timers.keys()]) if (k.startsWith('phase:')) this.clearTimer(k);
  }

  dispose() {
    this.disposed = true;
    for (const h of this.timers.values()) clearTimeout(h);
    this.timers.clear();
  }

  player(id: PlayerId): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  playerByDevice(deviceId: DeviceId): Player | undefined {
    return this.players.find((p) => p.deviceId === deviceId);
  }

  activePlayers(): Player[] {
    return this.players.filter((p) => isActive(p));
  }

  private requireHost(a: Actor) {
    if (a.playerId !== this.hostId) throw new GameError('NOT_HOST', "Seul l'hôte peut faire cela.");
  }

  private requireStatus(...s: RoomStatus[]) {
    if (!s.includes(this.status)) throw new GameError('INVALID_STATE', `Action impossible maintenant (${this.status}).`);
  }

  private requireGame(...phases: GamePhase[]): Game {
    const g = this.game;
    if (!g || this.status !== 'IN_GAME') throw new GameError('INVALID_STATE', 'Aucune partie en cours.');
    if (phases.length && !phases.includes(g.phase)) throw new GameError('INVALID_STATE', `Action impossible pendant ${g.phase}.`);
    return g;
  }

  private totemOwner(): Player | undefined {
    return this.playerByDevice(this.settings.totemDeviceId);
  }

  isTotem(deviceId: DeviceId) {
    return deviceId === this.settings.totemDeviceId;
  }

  private requireTotem(a: Actor) {
    if (!this.isTotem(a.deviceId)) throw new GameError('NOT_TOTEM', "Cette action doit venir du téléphone de jeu.");
  }

  private totemConnected(): boolean {
    const o = this.totemOwner();
    return !!o && o.presence === 'CONNECTED' && this.io.isConnected(this, o.id);
  }

  // ───────────────────────────── joueurs ─────────────────────────────

  addPlayer(nickname: string, avatar: string, deviceId: DeviceId): Player {
    const existing = this.playerByDevice(deviceId);
    if (existing?.presence === 'KICKED') throw new GameError('KICKED', 'Tu as été exclu de ce salon.');
    if (!PRE_GAME.includes(this.status)) {
      throw new GameError('GAME_IN_PROGRESS', 'La partie a déjà commencé.');
    }
    const taken = this.activePlayers().some((p) => p.id !== existing?.id && p.nickname.toLowerCase() === nickname.toLowerCase());
    if (taken) throw new GameError('NICKNAME_TAKEN', 'Ce pseudo est déjà pris dans ce salon.');
    if (existing && isActive(existing)) {
      existing.nickname = nickname;
      existing.avatar = avatar;
      this.changed();
      return existing;
    }
    if (this.activePlayers().length >= MAX_PLAYERS) throw new GameError('ROOM_FULL', `Le salon est complet (${MAX_PLAYERS} joueurs max).`);
    const usedColors = new Set(this.activePlayers().map((p) => p.color));
    const color = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];
    const p: Player = {
      id: randomUUID(),
      deviceId,
      nickname,
      avatar,
      color,
      isHost: false,
      presence: 'CONNECTED',
      joinedAt: this.now(),
      calibrated: false,
    };
    if (existing) this.players = this.players.filter((x) => x.id !== existing.id);
    this.players.push(p);
    if (!this.hostId || !isActive(this.player(this.hostId))) this.setHost(p.id);
    if (!this.settings.totemDeviceId) this.settings.totemDeviceId = deviceId;
    this.seating.order = addToCircle(this.seating.order, p.id);
    this.seating.confirmed = false;
    if (this.status === 'CALIBRATING') this.status = 'SEATING';
    for (const o of this.activePlayers()) if (o.id !== p.id) this.io.haptic(this, o.id, 'playerJoined');
    this.io.log('player_join', { code: this.code, nickname });
    this.changed();
    return p;
  }

  private setHost(id: PlayerId) {
    for (const p of this.players) p.isHost = p.id === id;
    this.hostId = id;
  }

  private migrateHost() {
    const candidates = this.activePlayers()
      .filter((p) => p.id !== this.hostId)
      .sort((a, b) => Number(b.presence === 'CONNECTED') - Number(a.presence === 'CONNECTED') || a.joinedAt - b.joinedAt);
    const next = candidates[0];
    if (next) {
      this.setHost(next.id);
      this.io.log('host_migrated', { code: this.code, to: next.nickname });
    }
  }

  /** Socket connecté / reconnecté. */
  onConnect(playerId: PlayerId) {
    const p = this.player(playerId);
    if (!p) return;
    if (p.presence === 'KICKED') throw new GameError('KICKED', 'Tu as été exclu de ce salon.');
    this.clearTimer(`grace:${playerId}`);
    const wasLeft = p.presence === 'LEFT';
    p.presence = 'CONNECTED';
    if (wasLeft && PRE_GAME.includes(this.status)) {
      this.seating.order = addToCircle(this.seating.order, p.id);
      this.seating.confirmed = false;
    }
    if (!isActive(this.player(this.hostId))) this.setHost(p.id);
    const g = this.game;
    if (g && this.status === 'IN_GAME' && g.phase === 'PAUSED') {
      if (g.pauseReason === 'TOTEM_OFFLINE' && this.isTotem(p.deviceId)) this.recoverFromPause();
      else if (g.pauseReason === 'NOT_ENOUGH_PLAYERS' && this.activePlayers().length >= MIN_PLAYERS && this.totemConnectedOrSelf(p)) this.recoverFromPause();
    }
    this.changed();
  }

  private totemConnectedOrSelf(p: Player) {
    return this.isTotem(p.deviceId) || this.totemConnected();
  }

  /** Socket perdu : période de grâce. */
  onDisconnect(playerId: PlayerId) {
    const p = this.player(playerId);
    if (!p || !isActive(p)) return;
    p.presence = 'DISCONNECTED_GRACE';
    this.setTimer(`grace:${playerId}`, this.t.disconnectGraceMs, () => this.markLeft(playerId));
    this.changed();
  }

  leave(a: Actor) {
    this.clearTimer(`grace:${a.playerId}`);
    this.markLeft(a.playerId);
  }

  kick(a: Actor, playerId: PlayerId) {
    this.requireHost(a);
    if (playerId === a.playerId) throw new GameError('INVALID_STATE', "L'hôte ne peut pas s'exclure lui-même.");
    const p = this.player(playerId);
    if (!p || !isActive(p)) throw new GameError('NOT_IN_ROOM', 'Joueur introuvable.');
    this.io.kicked(this, playerId);
    this.markLeft(playerId, 'KICKED');
  }

  private markLeft(playerId: PlayerId, status: 'LEFT' | 'KICKED' = 'LEFT') {
    const p = this.player(playerId);
    if (!p) return;
    if (p.presence === 'KICKED') return;
    p.presence = status;
    this.clearTimer(`grace:${playerId}`);
    this.io.log('player_left', { code: this.code, nickname: p.nickname, status });

    if (PRE_GAME.includes(this.status) || this.status === 'FINISHED') {
      if (status === 'LEFT') this.players = this.players.filter((x) => x.id !== playerId);
      this.seating.order = removeFromCircle(this.seating.order, playerId);
      this.seating.confirmed = false;
      if (this.status === 'CALIBRATING') this.status = 'SEATING';
      if (this.settings.totemDeviceId === p.deviceId) {
        const host = this.player(this.hostId);
        this.settings.totemDeviceId = (host && isActive(host) ? host : this.activePlayers()[0])?.deviceId ?? '';
      }
    }
    if (this.hostId === playerId) this.migrateHost();
    if (this.status === 'IN_GAME') this.onPlayerGoneInGame(p);
    this.changed();
  }

  private onPlayerGoneInGame(p: Player) {
    const g = this.game!;
    if (g.phase === 'GAME_OVER') return;
    const inRound = g.phase === 'PLAYING' || g.phase === 'COUNTDOWN';
    if (this.activePlayers().length < MIN_PLAYERS && !inRound) {
      this.pause('NOT_ENOUGH_PLAYERS');
      return;
    }
    if (this.isTotem(p.deviceId) && !inRound && g.phase !== 'PAUSED') {
      this.pause('TOTEM_OFFLINE');
      return;
    }
    if (g.phase === 'HANDOFF_PENDING' && g.handoff?.to === p.id) {
      // Le destinataire est parti : on vise le suivant.
      this.skipCurrentTurn();
    }
  }

  // ───────────────────────────── lobby / réglages ─────────────────────────────

  updateSettings(a: Actor, patch: Partial<GameSettings>) {
    this.requireHost(a);
    this.requireStatus(...PRE_GAME);
    if (patch.categories) {
      const cats = [...new Set(patch.categories)].filter((c) => this.words.has(c));
      if (!cats.length) throw new GameError('INVALID_PAYLOAD', 'Choisis au moins une catégorie.');
      patch.categories = cats;
    }
    if (patch.totemDeviceId !== undefined) {
      const owner = this.playerByDevice(patch.totemDeviceId);
      if (!owner || !isActive(owner)) throw new GameError('INVALID_PAYLOAD', 'Téléphone de jeu inconnu.');
    }
    this.settings = { ...this.settings, ...patch, mode: 'RELAY' };
    this.changed();
  }

  toSeating(a: Actor) {
    this.requireHost(a);
    this.requireStatus('LOBBY_OPEN', 'CALIBRATING');
    if (this.activePlayers().length < MIN_PLAYERS) throw new GameError('NOT_ENOUGH_PLAYERS', `Il faut au moins ${MIN_PLAYERS} joueurs.`);
    this.status = 'SEATING';
    this.seating.confirmed = false;
    this.changed();
  }

  backToLobby(a: Actor) {
    this.requireHost(a);
    this.requireStatus('SEATING', 'CALIBRATING');
    this.status = 'LOBBY_OPEN';
    this.changed();
  }

  setSeating(a: Actor, order: PlayerId[], direction: RotationDirection) {
    this.requireHost(a);
    this.requireStatus('SEATING', 'CALIBRATING', 'LOBBY_OPEN');
    const ids = this.activePlayers().map((p) => p.id);
    if (!isValidOrder(order, ids)) throw new GameError('SEATING_INVALID', "L'ordre doit contenir chaque joueur une seule fois.");
    this.seating = { order: [...order], direction, confirmed: false };
    this.seatingConflicts = [];
    if (this.status === 'CALIBRATING') this.status = 'SEATING';
    this.changed();
  }

  declareLeft(a: Actor, leftId: PlayerId) {
    this.requireStatus('SEATING', 'LOBBY_OPEN', 'CALIBRATING');
    const p = this.player(a.playerId)!;
    const l = this.player(leftId);
    if (!l || !isActive(l) || leftId === a.playerId) throw new GameError('INVALID_PAYLOAD', 'Voisin invalide.');
    p.declaredLeft = leftId;
    this.changed();
  }

  applyDeclarations(a: Actor): { ok: boolean; conflicts: CircleConflict[] } {
    this.requireHost(a);
    this.requireStatus('SEATING', 'LOBBY_OPEN', 'CALIBRATING');
    const active = this.activePlayers();
    const decl: Record<PlayerId, PlayerId | undefined> = {};
    for (const p of active) decl[p.id] = p.declaredLeft;
    const r = reconstructCircle(
      active.map((p) => p.id),
      decl,
    );
    if (r.ok) {
      this.seating = { ...this.seating, order: r.order, confirmed: false };
      this.seatingConflicts = [];
    } else {
      this.seatingConflicts = r.conflicts;
    }
    if (this.status === 'CALIBRATING') this.status = 'SEATING';
    this.changed();
    return r.ok ? { ok: true, conflicts: [] } : { ok: false, conflicts: r.conflicts };
  }

  confirmSeating(a: Actor) {
    this.requireHost(a);
    this.requireStatus('SEATING', 'LOBBY_OPEN');
    const ids = this.activePlayers().map((p) => p.id);
    if (ids.length < MIN_PLAYERS) throw new GameError('NOT_ENOUGH_PLAYERS', `Il faut au moins ${MIN_PLAYERS} joueurs.`);
    if (!isValidOrder(this.seating.order, ids)) throw new GameError('SEATING_INVALID', 'Le cercle ne contient pas tous les joueurs.');
    this.seating.confirmed = true;
    this.status = 'CALIBRATING';
    this.changed();
  }

  calibrationDone(a: Actor, profile: TiltProfile | null) {
    const p = this.player(a.playerId)!;
    p.calibrated = true;
    if (profile) p.tiltProfile = profile;
    this.changed();
  }

  // ───────────────────────────── partie ─────────────────────────────

  startGame(a: Actor) {
    this.requireHost(a);
    this.requireStatus('CALIBRATING', 'SEATING', 'LOBBY_OPEN');
    const active = this.activePlayers();
    const connected = active.filter((p) => p.presence === 'CONNECTED');
    if (connected.length < MIN_PLAYERS) throw new GameError('NOT_ENOUGH_PLAYERS', `Il faut au moins ${MIN_PLAYERS} joueurs connectés.`);
    if (!this.seating.confirmed || !isValidOrder(this.seating.order, active.map((p) => p.id))) {
      throw new GameError('SEATING_NOT_CONFIRMED', 'Le placement autour du cercle doit être confirmé.');
    }
    let owner = this.totemOwner();
    if (!owner || owner.presence !== 'CONNECTED') {
      owner = this.player(this.hostId)!;
      this.settings.totemDeviceId = owner.deviceId;
    }
    const order = this.seating.order;
    const first =
      this.settings.firstPlayer === 'HOST' && order.includes(this.hostId)
        ? this.hostId
        : order[Math.floor(this.random() * order.length)]!;
    const queue = buildTurnQueue(order, first, this.seating.direction, this.settings.turnsPerPlayer);
    const scores: Record<PlayerId, number> = {};
    for (const id of order) scores[id] = 0;
    this.game = {
      phase: 'TURN_PREPARE',
      holder: owner.id,
      turnQueue: queue,
      turnIndex: 0,
      round: null,
      history: [],
      scores,
      handoff: null,
      summaryEndsAt: null,
      countdownEndsAt: null,
      roundCounter: 0,
    };
    this.status = 'IN_GAME';
    this.io.log('game_start', { code: this.code, players: order.length, turns: queue.length });
    this.goToGuesser();
    this.changed();
  }

  private currentGuesser(): PlayerId | undefined {
    const g = this.game!;
    return g.turnQueue[g.turnIndex];
  }

  /** Amène le Totem au devineur courant : passage si nécessaire, sinon préparation. */
  private goToGuesser() {
    const g = this.game!;
    const guesser = this.currentGuesser();
    if (!guesser) return this.gameOver();
    if (g.holder === guesser) this.enterPrepare();
    else this.enterHandoff(g.holder, guesser);
  }

  private enterHandoff(from: PlayerId, to: PlayerId) {
    const g = this.game!;
    this.clearPhaseTimers();
    const now = this.now();
    g.phase = 'HANDOFF_PENDING';
    g.round = null;
    g.handoff = {
      from,
      to,
      requestedAt: now,
      armedAt: now + this.t.handoffArmMs,
      remindersSent: 0,
      hostOptionsAt: now + this.t.handoffHostOptionsMs,
    };
    this.io.haptic(this, to, 'incoming');
    const remind = () => {
      if (g.phase !== 'HANDOFF_PENDING' || !g.handoff) return;
      g.handoff.remindersSent++;
      this.io.haptic(this, to, 'incoming');
      const owner = this.totemOwner();
      if (owner) this.io.haptic(this, owner.id, 'handoffReminder');
      this.changed();
      this.setTimer('phase:handoffReminder', this.t.handoffReminderMs, remind);
    };
    this.setTimer('phase:handoffReminder', this.t.handoffReminderMs, remind);
    this.changed();
  }

  confirmHandoff(a: Actor, toPlayerId: PlayerId, source: 'TOTEM_HOLD' | 'COMPANION' | 'HOST_FORCE') {
    const g = this.requireGame('HANDOFF_PENDING', 'HANDOFF_CONFIRMED', 'TURN_PREPARE');
    if (g.phase !== 'HANDOFF_PENDING') {
      // Double confirmation (Totem + compagnon) : idempotent.
      if (g.holder === toPlayerId) return;
      throw new GameError('INVALID_STATE', 'Aucun passage en attente.');
    }
    const h = g.handoff!;
    if (h.to !== toPlayerId) throw new GameError('INVALID_PAYLOAD', "Ce n'est pas le bon destinataire.");
    if (source === 'TOTEM_HOLD') {
      this.requireTotem(a);
      if (this.now() < h.armedAt - 50) throw new GameError('INVALID_STATE', 'Patiente pendant l’animation de passage.');
    } else if (source === 'COMPANION') {
      if (a.playerId !== toPlayerId) throw new GameError('INVALID_STATE', 'Seul le destinataire peut confirmer depuis son téléphone.');
    } else {
      this.requireHost(a);
    }
    this.clearPhaseTimers();
    h.confirmedBy = source;
    g.holder = toPlayerId;
    g.phase = 'HANDOFF_CONFIRMED';
    const owner = this.totemOwner();
    if (owner) this.io.haptic(this, owner.id, 'handoffConfirmed');
    if (owner?.id !== toPlayerId) this.io.haptic(this, toPlayerId, 'handoffConfirmed');
    this.io.log('handoff_confirmed', { code: this.code, source });
    this.setTimer('phase:prepare', this.t.confirmToPrepareMs, () => this.enterPrepare());
    this.changed();
  }

  rejectHandoff(a: Actor) {
    const g = this.requireGame('HANDOFF_CONFIRMED', 'TURN_PREPARE');
    const h = g.handoff;
    if (!h || h.to !== a.playerId || g.holder !== a.playerId) throw new GameError('INVALID_STATE', 'Rien à annuler.');
    g.holder = h.from;
    this.enterHandoff(h.from, h.to);
  }

  hostForceHandoff(a: Actor) {
    this.requireHost(a);
    const g = this.requireGame('HANDOFF_PENDING');
    this.confirmHandoff(a, g.handoff!.to, 'HOST_FORCE');
  }

  hostSkipHandoff(a: Actor) {
    this.requireHost(a);
    this.requireGame('HANDOFF_PENDING');
    this.skipCurrentTurn();
  }

  /** Saute le tour courant (destinataire absent), vise le prochain joueur actif. */
  private skipCurrentTurn() {
    const g = this.game!;
    g.turnIndex++;
    this.advanceToActiveTurn();
  }

  private advanceToActiveTurn() {
    const g = this.game!;
    while (g.turnIndex < g.turnQueue.length && !isActive(this.player(g.turnQueue[g.turnIndex]!))) g.turnIndex++;
    if (g.turnIndex >= g.turnQueue.length) return this.gameOver();
    if (this.activePlayers().length < MIN_PLAYERS) return this.pause('NOT_ENOUGH_PLAYERS');
    const owner = this.totemOwner();
    if (!owner || !isActive(owner)) return this.pause('TOTEM_OFFLINE');
    this.goToGuesser();
  }

  private enterPrepare() {
    const g = this.game!;
    this.clearPhaseTimers();
    const guesser = this.currentGuesser()!;
    const cats = this.settings.categories;
    const category = cats[Math.floor(this.random() * cats.length)]!;
    g.round = {
      id: randomUUID(),
      index: g.roundCounter++,
      guesserId: guesser,
      category,
      deck: this.words.draw(category, DECK_SIZE, this.usedWords, this.random),
      cursor: 0,
      startsAt: null,
      endsAt: null,
      answers: [],
      closed: false,
      waitingFlush: false,
    };
    g.phase = 'TURN_PREPARE';
    g.countdownEndsAt = null;
    g.summaryEndsAt = null;
    this.changed();
  }

  turnReady(a: Actor, roundId: string) {
    const g = this.requireGame('TURN_PREPARE', 'COUNTDOWN');
    this.requireTotem(a);
    const r = g.round;
    if (!r || r.id !== roundId) throw new GameError('INVALID_STATE', 'Manche inconnue.');
    if (g.phase === 'COUNTDOWN') return; // idempotent
    const now = this.now();
    g.phase = 'COUNTDOWN';
    g.countdownEndsAt = now + this.t.countdownMs;
    r.startsAt = g.countdownEndsAt;
    r.endsAt = r.startsAt + this.settings.roundDurationSec * 1000 * this.t.roundDurationScale;
    this.setTimer('phase:play', this.t.countdownMs, () => {
      g.phase = 'PLAYING';
      this.changed();
    });
    this.setTimer('phase:close', r.endsAt + this.t.roundCloseGraceMs - now, () => this.onRoundTimeUp());
    const next = this.peekNextGuesser();
    if (next && next !== r.guesserId) {
      this.setTimer('phase:soon', r.endsAt - this.t.yourTurnSoonMs - now, () => this.io.haptic(this, next, 'yourTurnSoon'));
    }
    this.io.log('round_start', { code: this.code, round: r.index, category: r.category });
    this.changed();
  }

  private peekNextGuesser(): PlayerId | null {
    const g = this.game!;
    for (let i = g.turnIndex + 1; i < g.turnQueue.length; i++) {
      const id = g.turnQueue[i]!;
      if (isActive(this.player(id))) return id;
    }
    return null;
  }

  /** Applique une réponse. Retourne false si c'est un doublon. */
  private applyAnswer(r: Round, cursor: number, result: 'CORRECT' | 'PASS', ts: number): boolean {
    if (r.closed) throw new GameError('INVALID_STATE', 'La manche est terminée.');
    if (r.startsAt === null || r.endsAt === null) throw new GameError('INVALID_STATE', "La manche n'a pas commencé.");
    if (cursor < r.cursor) return false;
    if (cursor > r.cursor) throw new GameError('INVALID_STATE', 'Réponse hors séquence.');
    if (ts > r.endsAt + this.t.answerToleranceMs) throw new GameError('INVALID_STATE', 'Réponse arrivée après la fin du chrono.');
    if (result === 'PASS' && this.settings.maxSkipsPerRound !== null) {
      const passes = r.answers.filter((x) => x.result === 'PASS').length;
      if (passes >= this.settings.maxSkipsPerRound) throw new GameError('INVALID_STATE', 'Plus de passes disponibles.');
    }
    const w = r.deck[cursor];
    if (!w) throw new GameError('INVALID_STATE', 'Plus de mots disponibles.');
    r.answers.push({ cursor, wordId: w.id, word: w.word, result, serverTs: Math.min(ts, r.endsAt), contested: false });
    this.usedWords.add(w.id);
    r.cursor++;
    if (r.deck.length - r.cursor < 10) {
      r.deck.push(...this.words.draw(r.category, 20, this.usedWords, this.random, new Set(r.deck.map((d) => d.id))));
    }
    return true;
  }

  answer(a: Actor, roundId: string, cursor: number, result: 'CORRECT' | 'PASS', clientTs: number) {
    const g = this.requireGame('PLAYING', 'COUNTDOWN');
    this.requireTotem(a);
    const r = g.round;
    if (!r || r.id !== roundId) throw new GameError('INVALID_STATE', 'Manche inconnue.');
    const applied = this.applyAnswer(r, cursor, result, clientTs);
    if (applied) {
      this.recomputeScores();
      this.changed();
    }
    return { applied };
  }

  flush(a: Actor, roundId: string, answers: { cursor: number; result: 'CORRECT' | 'PASS'; clientTs: number }[]) {
    this.requireTotem(a);
    const g = this.requireGame();
    const r = g.round;
    if (!r || r.id !== roundId || r.closed) return { accepted: 0 };
    let accepted = 0;
    for (const x of [...answers].sort((p, q) => p.cursor - q.cursor)) {
      try {
        if (this.applyAnswer(r, x.cursor, x.result, x.clientTs)) accepted++;
      } catch {
        /* réponse rejetée : on continue */
      }
    }
    this.recomputeScores();
    if (r.endsAt !== null && this.now() >= r.endsAt) this.closeRound();
    else this.changed();
    return { accepted };
  }

  private onRoundTimeUp() {
    const g = this.game!;
    const r = g.round;
    if (!r || r.closed) return;
    if (this.totemConnected()) return this.closeRound();
    // Totem hors ligne : on attend son flush.
    r.waitingFlush = true;
    this.setTimer('phase:flushWait', this.t.offlineFlushWaitMs, () => this.closeRound());
    this.changed();
  }

  private closeRound() {
    const g = this.game!;
    const r = g.round;
    if (!r || r.closed) return;
    this.clearPhaseTimers();
    r.closed = true;
    r.waitingFlush = false;
    const w = r.deck[r.cursor];
    if (w) {
      r.answers.push({ cursor: r.cursor, wordId: w.id, word: w.word, result: 'TIMEOUT', serverTs: r.endsAt ?? this.now(), contested: false });
      this.usedWords.add(w.id);
    }
    g.history.push(r);
    this.recomputeScores();
    g.phase = 'ROUND_SUMMARY';
    g.summaryEndsAt = this.now() + this.t.roundSummaryMs;
    this.io.log('round_end', { code: this.code, round: r.index, correct: r.answers.filter((x) => x.result === 'CORRECT').length });
    const owner = this.totemOwner();
    if (!owner || !isActive(owner)) {
      this.pause('TOTEM_OFFLINE');
      return;
    }
    this.setTimer('phase:summary', this.t.roundSummaryMs, () => this.endSummary());
    this.changed();
  }

  summaryContinue(a: Actor) {
    this.requireGame('ROUND_SUMMARY');
    if (!this.isTotem(a.deviceId) && a.playerId !== this.hostId) throw new GameError('NOT_TOTEM', 'Seul le téléphone de jeu ou l’hôte peut continuer.');
    this.endSummary();
  }

  private endSummary() {
    const g = this.game!;
    this.clearPhaseTimers();
    g.round = null;
    g.summaryEndsAt = null;
    g.turnIndex++;
    this.advanceToActiveTurn();
    this.changed();
  }

  contest(a: Actor, roundId: string, cursor: number) {
    const g = this.requireGame();
    if (!this.settings.allowContest) throw new GameError('INVALID_STATE', 'Les contestations sont désactivées.');
    const r = g.history.find((x) => x.id === roundId) ?? (g.round?.id === roundId ? g.round : undefined);
    if (!r) throw new GameError('INVALID_STATE', 'Manche inconnue.');
    if (r.guesserId === a.playerId) throw new GameError('INVALID_STATE', 'Le devineur ne peut pas contester sa propre manche.');
    const ans = r.answers.find((x) => x.cursor === cursor);
    if (!ans || ans.result === 'TIMEOUT') throw new GameError('INVALID_STATE', 'Réponse introuvable.');
    ans.contested = true;
    ans.contestedBy = a.playerId;
    this.changed();
  }

  resolveContest(a: Actor, roundId: string, cursor: number, resolution: 'UPHELD' | 'REVERSED') {
    this.requireHost(a);
    const g = this.game;
    if (!g) throw new GameError('INVALID_STATE', 'Aucune partie.');
    const r = g.history.find((x) => x.id === roundId) ?? (g.round?.id === roundId ? g.round : undefined);
    const ans = r?.answers.find((x) => x.cursor === cursor);
    if (!ans || !ans.contested) throw new GameError('INVALID_STATE', 'Aucune contestation sur ce mot.');
    ans.contestResolution = resolution;
    this.recomputeScores();
    this.changed();
  }

  private recomputeScores() {
    const g = this.game!;
    const rounds = [...g.history];
    if (g.round && !g.round.closed) rounds.push(g.round);
    g.scores = computeScores(this.seating.order, rounds, this.settings.skipPenalty);
  }

  transferTotem(a: Actor, deviceId: DeviceId) {
    this.requireHost(a);
    const target = this.playerByDevice(deviceId);
    if (!target || !isActive(target) || target.presence !== 'CONNECTED') throw new GameError('INVALID_PAYLOAD', "Ce téléphone n'est pas connecté.");
    if (this.status !== 'IN_GAME') {
      this.settings.totemDeviceId = deviceId;
      this.changed();
      return;
    }
    const g = this.game!;
    if (g.phase === 'PLAYING' || g.phase === 'COUNTDOWN') throw new GameError('INVALID_STATE', 'Impossible pendant une manche.');
    this.settings.totemDeviceId = deviceId;
    g.holder = target.id;
    this.io.log('totem_transfer', { code: this.code, to: target.nickname });
    if (g.phase === 'PAUSED') {
      if (g.pauseReason === 'TOTEM_OFFLINE') this.recoverFromPause();
    } else if (g.phase !== 'ROUND_SUMMARY' && g.phase !== 'GAME_OVER') {
      this.goToGuesser();
    }
    this.changed();
  }

  private pause(reason: 'HOST' | 'TOTEM_OFFLINE' | 'NOT_ENOUGH_PLAYERS') {
    const g = this.game!;
    if (g.phase === 'PAUSED') {
      g.pauseReason = reason;
      this.changed();
      return;
    }
    this.clearPhaseTimers();
    g.pausedFrom = g.phase;
    g.pauseReason = reason;
    g.phase = 'PAUSED';
    this.io.log('game_paused', { code: this.code, reason });
    this.changed();
  }

  private recoverFromPause() {
    const g = this.game!;
    const from = g.pausedFrom ?? 'TURN_PREPARE';
    g.pausedFrom = undefined;
    g.pauseReason = undefined;
    if (from === 'ROUND_SUMMARY') {
      g.phase = 'ROUND_SUMMARY';
      g.summaryEndsAt = this.now() + this.t.roundSummaryMs;
      this.setTimer('phase:summary', this.t.roundSummaryMs, () => this.endSummary());
    } else if (from === 'TURN_PREPARE' && g.round && g.round.startsAt === null && g.holder === g.round.guesserId) {
      g.phase = 'TURN_PREPARE';
    } else {
      // Revalide la file (des joueurs ont pu partir) puis reprend le passage/la préparation.
      while (g.turnIndex < g.turnQueue.length && !isActive(this.player(g.turnQueue[g.turnIndex]!))) g.turnIndex++;
      if (g.turnIndex >= g.turnQueue.length) return this.gameOver();
      this.goToGuesser();
    }
    this.changed();
  }

  hostPause(a: Actor) {
    this.requireHost(a);
    this.requireGame('TURN_PREPARE', 'ROUND_SUMMARY', 'HANDOFF_PENDING', 'HANDOFF_CONFIRMED');
    this.pause('HOST');
  }

  hostResume(a: Actor) {
    this.requireHost(a);
    const g = this.requireGame('PAUSED');
    if (g.pauseReason === 'TOTEM_OFFLINE' && !this.totemConnected()) {
      throw new GameError('INVALID_STATE', "Le téléphone de jeu est hors ligne : transfère le rôle à un autre téléphone.");
    }
    if (this.activePlayers().length < MIN_PLAYERS) throw new GameError('NOT_ENOUGH_PLAYERS', 'Pas assez de joueurs.');
    this.recoverFromPause();
  }

  private gameOver() {
    const g = this.game!;
    this.clearPhaseTimers();
    g.phase = 'GAME_OVER';
    g.handoff = null;
    g.round = null;
    this.status = 'FINISHED';
    this.recomputeScores();
    this.io.log('game_over', { code: this.code });
    this.changed();
  }

  abort(a: Actor) {
    this.requireHost(a);
    this.requireGame();
    this.gameOver();
  }

  rematch(a: Actor) {
    this.requireHost(a);
    this.requireStatus('FINISHED', 'IN_GAME');
    this.clearPhaseTimers();
    this.game = null;
    this.players = this.players.filter((p) => p.presence !== 'LEFT');
    this.seating.order = this.seating.order.filter((id) => isActive(this.player(id)));
    for (const p of this.activePlayers()) this.seating.order = addToCircle(this.seating.order, p.id);
    this.seating.confirmed = isValidOrder(
      this.seating.order,
      this.activePlayers().map((p) => p.id),
    );
    this.status = 'LOBBY_OPEN';
    this.changed();
  }

  isEmpty(): boolean {
    return !this.players.some((p) => p.presence === 'CONNECTED' || p.presence === 'DISCONNECTED_GRACE');
  }

  // ───────────────────────────── vues ─────────────────────────────

  private roundPublic(r: Round, forTotem: boolean, live: boolean, forPlayerId?: PlayerId): RoundPublic {
    const g = this.game!;
    // Le téléphone personnel du devineur ne reçoit jamais le mot (anti-triche).
    const companionAllowed = this.settings.showWordOnCompanions && forPlayerId !== r.guesserId;
    const showWord = live && !r.closed && (g.phase === 'PLAYING' || g.phase === 'COUNTDOWN') && (forTotem || companionAllowed);
    return {
      id: r.id,
      index: r.index,
      guesserId: r.guesserId,
      category: r.category,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      cursor: r.cursor,
      currentWord: showWord && g.phase === 'PLAYING' ? (r.deck[r.cursor]?.word ?? null) : null,
      answers: r.answers,
      closed: r.closed,
      maxSkips: this.settings.maxSkipsPerRound,
      ...(forTotem && live && !r.closed ? { deck: r.deck } : {}),
    };
  }

  toPublic(forDeviceId: DeviceId): RoomPublic {
    const forTotem = this.isTotem(forDeviceId);
    const forPlayerId = this.playerByDevice(forDeviceId)?.id;
    const g = this.game;
    let game: GameStatePublic | null = null;
    if (g) {
      const nextPlayerId = g.phase === 'HANDOFF_PENDING' ? (g.handoff?.to ?? null) : this.peekNextGuesser();
      game = {
        phase: g.phase,
        pausedFrom: g.pausedFrom,
        pauseReason: g.pauseReason,
        holderPlayerId: g.holder,
        nextPlayerId,
        totemDeviceId: this.settings.totemDeviceId,
        turnQueue: g.turnQueue,
        turnIndex: g.turnIndex,
        totalTurns: g.turnQueue.length,
        currentRound: g.round ? this.roundPublic(g.round, forTotem, true, forPlayerId) : null,
        history: g.history.map((r) => this.roundPublic(r, false, false)),
        scores: g.scores,
        handoff: g.handoff,
        summaryEndsAt: g.summaryEndsAt,
        countdownEndsAt: g.countdownEndsAt,
      };
    }
    return {
      code: this.code,
      status: this.status,
      hostId: this.hostId,
      players: this.players.map((p) => ({ ...p })),
      seating: this.seating,
      settings: this.settings,
      game,
      stateVersion: this.stateVersion,
      createdAt: this.createdAt,
      lastActivityAt: this.lastActivityAt,
      categories: this.words.categories(),
      seatingConflicts: this.seatingConflicts,
    };
  }
}
