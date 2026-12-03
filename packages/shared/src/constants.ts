export const APP_NAME = 'FRONTO';
export const PROTOCOL_VERSION = 1;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;

export const DISCONNECT_GRACE_MS = 60_000;
export const ROOM_TTL_MS = 30 * 60_000;
export const ROUND_CLOSE_GRACE_MS = 500;
export const ROUND_OFFLINE_FLUSH_WAIT_MS = 10_000;
export const COUNTDOWN_MS = 3_000;
export const ROUND_SUMMARY_MS = 8_000;
export const HANDOFF_ARM_DELAY_MS = 1_200;
export const HANDOFF_REMINDER_MS = 20_000;
export const HANDOFF_HOST_OPTIONS_MS = 45_000;
export const YOUR_TURN_SOON_MS = 10_000;
export const DECK_SIZE = 40;

export const PLAYER_COLORS = [
  '#FF4D6D', '#FFB703', '#06D6A0', '#4CC9F0', '#9B5DE5', '#F15BB5',
  '#FB8500', '#80ED99', '#3A86FF', '#FFD60A', '#E63946', '#00F5D4',
] as const;

export const AVATARS = ['🦊', '🐼', '🐸', '🦁', '🐙', '🦄', '🐵', '🐯', '🐧', '🐨', '🦖', '🐝', '🦉', '🐳', '🍕', '👽'] as const;

export const ROUND_DURATIONS = [30, 45, 60, 90, 120] as const;
export const TURNS_PER_PLAYER = [1, 2, 3, 4, 5] as const;
