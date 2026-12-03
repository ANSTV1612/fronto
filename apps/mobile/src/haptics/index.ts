import * as Haptics from 'expo-haptics';
import { Platform, Vibration } from 'react-native';
import { useApp } from '../store/app';

export type HapticPattern =
  | 'join'
  | 'correct'
  | 'pass'
  | 'tick'
  | 'roundEnd'
  | 'handoffOut'
  | 'incoming'
  | 'handoffConfirmed'
  | 'yourTurnSoon'
  | 'countdown'
  | 'go'
  | 'error'
  | 'select';

/** Motifs de vibration (Android : ms [pause, vibre, pause, vibre…]). */
const PATTERNS: Partial<Record<HapticPattern, number[]>> = {
  handoffOut: [0, 120, 80, 120, 80, 350],
  incoming: [0, 300, 150, 300],
  roundEnd: [0, 600],
  yourTurnSoon: [0, 80, 120, 80],
};

export function haptic(p: HapticPattern) {
  const { hapticsEnabled } = useApp.getState().prefs;
  if (!hapticsEnabled) return;
  try {
    const pattern = PATTERNS[p];
    if (pattern && Platform.OS === 'android') {
      Vibration.vibrate(pattern);
      return;
    }
    switch (p) {
      case 'correct':
      case 'go':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case 'pass':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), 90);
        break;
      case 'tick':
      case 'countdown':
      case 'select':
        void Haptics.selectionAsync();
        break;
      case 'join':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case 'handoffConfirmed':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case 'error':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
      default:
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    /* haptique indisponible */
  }
}
