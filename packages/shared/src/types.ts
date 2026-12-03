export type PlayerId = string;
export type DeviceId = string;

export type PresenceStatus = 'CONNECTED' | 'DISCONNECTED_GRACE' | 'LEFT' | 'KICKED';

export interface Player {
  id: PlayerId;
  deviceId: DeviceId;
  nickname: string;
  color: string;
  avatar: string;
  isHost: boolean;
  presence: PresenceStatus;
  joinedAt: number;
  calibrated: boolean;
  /** Profil d'inclinaison personnel (mesuré sur le téléphone du joueur), utilisé par le Totem quand il le tient. */
  tiltProfile?: TiltProfile | null;
  /** Placement assisté : qui ce joueur déclare avoir à sa gauche */
  declaredLeft?: PlayerId;
}

export interface TiltProfile {
  neutralDeg: number;
  downSign: 1 | -1;
  downThresholdDeg: number;
  upThresholdDeg: number;
}

export type RotationDirection = 'CLOCKWISE' | 'COUNTER_CLOCKWISE';

export interface Seating {
  /** Ordre circulaire : en sens horaire, order[i+1] est le voisin de GAUCHE de order[i]. */
  order: PlayerId[];
  direction: RotationDirection;
  confirmed: boolean;
}

export type GameMode = 'RELAY';

export interface GameSettings {
  mode: GameMode;
  categories: string[];
  roundDurationSec: number;
  turnsPerPlayer: number;
  showWordOnCompanions: boolean;
  allowContest: boolean;
  skipPenalty: 0 | -1;
  maxSkipsPerRound: number | null;
  totemDeviceId: DeviceId;
  firstPlayer: 'HOST' | 'RANDOM';
}

export type RoomStatus = 'LOBBY_OPEN' | 'SEATING' | 'CALIBRATING' | 'IN_GAME' | 'FINISHED' | 'CLOSED';

export type GamePhase =
  | 'TURN_PREPARE'
  | 'COUNTDOWN'
  | 'PLAYING'
  | 'ROUND_SUMMARY'
  | 'HANDOFF_PENDING'
  | 'HANDOFF_CONFIRMED'
  | 'PAUSED'
  | 'GAME_OVER';

export type AnswerResult = 'CORRECT' | 'PASS' | 'TIMEOUT';

export interface AnswerRecord {
  cursor: number;
  wordId: string;
  word: string;
  result: AnswerResult;
  serverTs: number;
  contested: boolean;
  contestedBy?: PlayerId;
  contestResolution?: 'UPHELD' | 'REVERSED';
}

export interface DeckWord {
  id: string;
  word: string;
}

/** Vue publique d'une manche (le deck n'est envoyé qu'au Totem). */
export interface RoundPublic {
  id: string;
  index: number;
  guesserId: PlayerId;
  category: string;
  startsAt: number | null;
  endsAt: number | null;
  cursor: number;
  /** Mot courant : présent uniquement si showWordOnCompanions (ou pour le Totem). */
  currentWord: string | null;
  answers: AnswerRecord[];
  closed: boolean;
  /** Deck complet : uniquement dans le snapshot envoyé au Totem. */
  deck?: DeckWord[];
  maxSkips: number | null;
}

export interface HandoffInfo {
  from: PlayerId;
  to: PlayerId;
  requestedAt: number;
  armedAt: number;
  remindersSent: number;
  hostOptionsAt: number;
  confirmedBy?: 'TOTEM_HOLD' | 'COMPANION' | 'HOST_FORCE';
}

export interface GameStatePublic {
  phase: GamePhase;
  pausedFrom?: GamePhase;
  pauseReason?: 'HOST' | 'TOTEM_OFFLINE' | 'NOT_ENOUGH_PLAYERS';
  holderPlayerId: PlayerId;
  nextPlayerId: PlayerId | null;
  totemDeviceId: DeviceId;
  turnQueue: PlayerId[];
  turnIndex: number;
  totalTurns: number;
  currentRound: RoundPublic | null;
  history: RoundPublic[];
  scores: Record<PlayerId, number>;
  handoff: HandoffInfo | null;
  summaryEndsAt: number | null;
  countdownEndsAt: number | null;
}

export interface RoomPublic {
  code: string;
  status: RoomStatus;
  hostId: PlayerId;
  players: Player[];
  seating: Seating;
  settings: GameSettings;
  game: GameStatePublic | null;
  stateVersion: number;
  createdAt: number;
  lastActivityAt: number;
  categories: CategoryInfo[];
  seatingConflicts: import('./rotation').CircleConflict[];
}

export interface CategoryInfo {
  id: string;
  label: string;
  emoji: string;
  count: number;
}

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
}

export type ErrorCode =
  | 'INVALID_PAYLOAD'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'GAME_IN_PROGRESS'
  | 'NICKNAME_TAKEN'
  | 'NOT_HOST'
  | 'NOT_IN_ROOM'
  | 'INVALID_SESSION'
  | 'INVALID_STATE'
  | 'NOT_ENOUGH_PLAYERS'
  | 'SEATING_NOT_CONFIRMED'
  | 'SEATING_INVALID'
  | 'NOT_TOTEM'
  | 'RATE_LIMITED'
  | 'KICKED'
  | 'INTERNAL';

export type Ack<T = unknown> = { ok: true; data: T } | { ok: false; error: ErrorPayload };
