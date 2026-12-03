import { z } from 'zod';
import { AVATARS, MAX_PLAYERS, NICKNAME_MAX, NICKNAME_MIN, ROOM_CODE_LENGTH, ROUND_DURATIONS, TURNS_PER_PLAYER } from './constants';

const actionId = z.string().min(8).max(64);
const id = z.string().min(1).max(64);

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001F\\u007F-\\u009F\\u200B-\\u200F\\u2028-\\u202E]', 'g');
export function sanitizeNickname(raw: string): string {
  return raw.replace(/\s+/g, ' ').replace(CONTROL_CHARS, '').replace(/ +/g, ' ').trim();
}

export const nicknameSchema = z
  .string()
  .transform(sanitizeNickname)
  .pipe(z.string().min(NICKNAME_MIN).max(NICKNAME_MAX));

export const roomCodeSchema = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().length(ROOM_CODE_LENGTH).regex(/^[A-Z0-9]+$/));

const avatarSchema = z.string().refine((a) => (AVATARS as readonly string[]).includes(a), 'avatar inconnu');

const base = { actionId };

export const C2S = {
  'time:ping': z.object({ clientSendTs: z.number() }),
  'room:create': z.object({ ...base, nickname: nicknameSchema, avatar: avatarSchema, deviceId: id }),
  'room:join': z.object({ ...base, code: roomCodeSchema, nickname: nicknameSchema, avatar: avatarSchema, deviceId: id }),
  'room:resume': z.object({ code: roomCodeSchema, sessionToken: z.string().min(16).max(128) }),
  'room:leave': z.object({ ...base }),
  'room:kick': z.object({ ...base, playerId: id }),
  'room:requestSnapshot': z.object({}),
  'settings:update': z.object({
    ...base,
    patch: z
      .object({
        categories: z.array(z.string().max(40)).min(1).max(30),
        roundDurationSec: z.number().refine((n) => (ROUND_DURATIONS as readonly number[]).includes(n)),
        turnsPerPlayer: z.number().refine((n) => (TURNS_PER_PLAYER as readonly number[]).includes(n)),
        showWordOnCompanions: z.boolean(),
        allowContest: z.boolean(),
        skipPenalty: z.union([z.literal(0), z.literal(-1)]),
        maxSkipsPerRound: z.number().int().min(1).max(50).nullable(),
        totemDeviceId: id,
        firstPlayer: z.enum(['HOST', 'RANDOM']),
      })
      .partial(),
  }),
  'room:toSeating': z.object({ ...base }),
  'room:backToLobby': z.object({ ...base }),
  'seating:set': z.object({
    ...base,
    order: z.array(id).min(1).max(MAX_PLAYERS),
    direction: z.enum(['CLOCKWISE', 'COUNTER_CLOCKWISE']),
  }),
  'seating:declareLeft': z.object({ ...base, leftPlayerId: id }),
  'seating:applyDeclarations': z.object({ ...base }),
  'seating:confirm': z.object({ ...base }),
  'calibration:done': z.object({
    ...base,
    profile: z
      .object({
        neutralDeg: z.number().min(-90).max(90),
        downSign: z.union([z.literal(1), z.literal(-1)]),
        downThresholdDeg: z.number().min(20).max(80),
        upThresholdDeg: z.number().min(20).max(80),
      })
      .nullable(),
  }),
  'game:start': z.object({ ...base }),
  'turn:ready': z.object({ ...base, roundId: id }),
  'round:answer': z.object({
    ...base,
    roundId: id,
    cursor: z.number().int().min(0).max(1000),
    result: z.enum(['CORRECT', 'PASS']),
    clientTs: z.number(),
  }),
  'round:flush': z.object({
    ...base,
    roundId: id,
    answers: z
      .array(
        z.object({
          actionId,
          cursor: z.number().int().min(0).max(1000),
          result: z.enum(['CORRECT', 'PASS']),
          clientTs: z.number(),
        }),
      )
      .max(500),
  }),
  'round:contest': z.object({ ...base, roundId: id, cursor: z.number().int().min(0) }),
  'round:resolveContest': z.object({
    ...base,
    roundId: id,
    cursor: z.number().int().min(0),
    resolution: z.enum(['UPHELD', 'REVERSED']),
  }),
  'summary:continue': z.object({ ...base }),
  'handoff:confirm': z.object({ ...base, toPlayerId: id, source: z.enum(['TOTEM_HOLD', 'COMPANION']) }),
  'handoff:reject': z.object({ ...base }),
  'handoff:skip': z.object({ ...base }),
  'handoff:force': z.object({ ...base }),
  'totem:transfer': z.object({ ...base, deviceId: id }),
  'game:pause': z.object({ ...base }),
  'game:resume': z.object({ ...base }),
  'game:abort': z.object({ ...base }),
  'game:rematch': z.object({ ...base }),
} as const;

export type C2SEvent = keyof typeof C2S;
export type C2SPayload<E extends C2SEvent> = z.infer<(typeof C2S)[E]>;
/** Payload côté émetteur (avant transformations zod). */
export type C2SInput<E extends C2SEvent> = z.input<(typeof C2S)[E]>;

export const S2C_EVENTS = {
  snapshot: 'room:snapshot',
  deck: 'round:deck',
  haptic: 'fx:haptic',
  kicked: 'room:kicked',
  error: 'error',
} as const;

export type HapticCue = 'incoming' | 'handoffReminder' | 'yourTurnSoon' | 'handoffConfirmed' | 'playerJoined';

export interface JoinResult {
  code: string;
  playerId: string;
  sessionToken: string;
}
