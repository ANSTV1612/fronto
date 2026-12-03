import Constants from 'expo-constants';
import { useApp } from './store/app';

const extra = (Constants.expoConfig?.extra ?? {}) as { serverUrl?: string };

/** URL du serveur temps réel, injectée au build (EXPO_PUBLIC_SERVER_URL). */
export const DEFAULT_SERVER_URL: string = process.env.EXPO_PUBLIC_SERVER_URL ?? extra.serverUrl ?? 'http://10.0.2.2:3001';

/** URL effective : réglage utilisateur sinon URL du build. */
export function getServerUrl(): string {
  const custom = useApp.getState().prefs.serverUrl?.trim();
  return custom ? custom.replace(/\/$/, '') : DEFAULT_SERVER_URL;
}

/** URL HTTPS de secours encodée dans le QR code (page qui ouvre l'app). */
export function joinUrl(code: string) {
  return `${getServerUrl().replace(/^ws/, 'http').replace(/\/$/, '')}/join/${code}`;
}

export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
