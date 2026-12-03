import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useApp } from '../store/app';

const SOURCES = {
  correct: require('../../assets/sounds/correct.wav'),
  pass: require('../../assets/sounds/pass.wav'),
  tick: require('../../assets/sounds/tick.wav'),
  end: require('../../assets/sounds/end.wav'),
  handoff: require('../../assets/sounds/handoff.wav'),
  received: require('../../assets/sounds/received.wav'),
  go: require('../../assets/sounds/go.wav'),
  join: require('../../assets/sounds/join.wav'),
} as const;

export type Sound = keyof typeof SOURCES;
const players = new Map<Sound, AudioPlayer>();
let ready = false;

export async function initAudio() {
  if (ready) return;
  ready = true;
  try {
    // Respecte le mode silencieux (iOS) ; mélange avec la musique de soirée.
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
  } catch {
    /* ignore */
  }
}

export function play(s: Sound) {
  if (!useApp.getState().prefs.soundEnabled) return;
  try {
    let p = players.get(s);
    if (!p) {
      p = createAudioPlayer(SOURCES[s]);
      players.set(s, p);
    }
    p.seekTo(0);
    p.play();
  } catch {
    /* son indisponible */
  }
}
