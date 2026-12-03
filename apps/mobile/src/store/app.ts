import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RoomPublic, TiltConfig, TiltProfile } from '@fronto/shared';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type ConnState = 'idle' | 'connecting' | 'connected' | 'disconnected';

export interface PendingAnswer {
  actionId: string;
  roundId: string;
  cursor: number;
  result: 'CORRECT' | 'PASS';
  clientTs: number;
}

export interface Prefs {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  /** Mode accessibilité : boutons uniquement (pas de capteurs). */
  buttonsOnly: boolean;
  /** Zones tactiles haut/bas en plus des capteurs pendant la manche. */
  tapZones: boolean;
  tilt: Partial<TiltConfig>;
  onboardingDone: boolean;
  /** URL du serveur choisie dans les réglages (vide = URL intégrée au build). */
  serverUrl?: string;
}

export interface Session {
  code: string;
  playerId: string;
  sessionToken: string;
}

interface AppState {
  hydrated: boolean;
  profile: { nickname: string; avatar: string; deviceId: string };
  prefs: Prefs;
  /** Convention de signe des capteurs de CET appareil (mesurée à la calibration). */
  deviceDownSign: 1 | -1 | null;
  /** Profil personnel d'inclinaison (envoyé au serveur, utilisé par le Totem quand je le tiens). */
  myTiltProfile: TiltProfile | null;
  session: Session | null;
  room: RoomPublic | null;
  conn: ConnState;
  everConnected: boolean;
  clockOffset: number;
  rtt: number;
  pendingAnswers: PendingAnswer[];
  notice: { kind: 'info' | 'error'; text: string; at: number } | null;

  setProfile(p: Partial<AppState['profile']>): void;
  setPrefs(p: Partial<Prefs>): void;
  setSession(s: Session | null): void;
  setRoom(r: RoomPublic | null): void;
  notify(text: string, kind?: 'info' | 'error'): void;
}

export const useApp = create<AppState>()(
  persist(
    (set) => ({
      hydrated: false,
      profile: { nickname: '', avatar: '🦊', deviceId: Crypto.randomUUID() },
      prefs: { soundEnabled: true, hapticsEnabled: true, buttonsOnly: false, tapZones: true, tilt: {}, onboardingDone: false },
      deviceDownSign: null,
      myTiltProfile: null,
      session: null,
      room: null,
      conn: 'idle',
      everConnected: false,
      clockOffset: 0,
      rtt: 0,
      pendingAnswers: [],
      notice: null,
      setProfile: (p) => set((s) => ({ profile: { ...s.profile, ...p } })),
      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      setSession: (session) => set({ session }),
      setRoom: (room) => set({ room }),
      notify: (text, kind = 'info') => set({ notice: { kind, text, at: Date.now() } }),
    }),
    {
      name: 'fronto-app-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({
        profile: s.profile,
        prefs: s.prefs,
        deviceDownSign: s.deviceDownSign,
        myTiltProfile: s.myTiltProfile,
        session: s.session,
        pendingAnswers: s.pendingAnswers,
      }),
      onRehydrateStorage: () => () => useApp.setState({ hydrated: true }),
    },
  ),
);

/** Heure serveur estimée. */
export const serverNow = () => Date.now() + useApp.getState().clockOffset;
