import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as { serverUrl?: string };

/** URL du serveur temps réel, injectée au build (EXPO_PUBLIC_SERVER_URL). */
export const SERVER_URL: string = process.env.EXPO_PUBLIC_SERVER_URL ?? extra.serverUrl ?? 'http://10.0.2.2:3001';

/** URL HTTPS de secours encodée dans le QR code (page qui ouvre l'app). */
export function joinUrl(code: string) {
  return `${SERVER_URL.replace(/^ws/, 'http').replace(/\/$/, '')}/join/${code}`;
}

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
