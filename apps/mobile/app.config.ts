import type { ExpoConfig } from 'expo/config';

const SERVER_URL = process.env.EXPO_PUBLIC_SERVER_URL ?? 'http://10.0.2.2:3001';
const VERSION = '1.0.0';
const VERSION_CODE = Number(process.env.FRONTO_VERSION_CODE ?? 1);

const config: ExpoConfig = {
  name: 'FRONTO',
  slug: 'fronto',
  scheme: 'fronto',
  version: VERSION,
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#0E0B1F',
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'app.fronto.game',
    infoPlist: {
      NSMotionUsageDescription: "FRONTO utilise les capteurs de mouvement pour détecter quand tu inclines le téléphone (bonne réponse / passer).",
      NSCameraUsageDescription: 'FRONTO utilise la caméra uniquement pour scanner le QR code d’un salon.',
    },
  },
  android: {
    package: 'app.fronto.game',
    versionCode: VERSION_CODE,
    adaptiveIcon: {
      backgroundColor: '#0E0B1F',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: ['android.permission.VIBRATE', 'android.permission.CAMERA'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.ACTIVITY_RECOGNITION',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    ],
    predictiveBackGestureEnabled: false,
    intentFilters: [
      {
        action: 'VIEW',
        data: [{ scheme: 'fronto', host: 'join' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  plugins: [
    'expo-router',
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false, enableBackgroundRecording: false }],
    'expo-font',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 200, resizeMode: 'contain', backgroundColor: '#0E0B1F' },
    ],
    ['expo-camera', { cameraPermission: 'FRONTO utilise la caméra uniquement pour scanner le QR code d’un salon.', recordAudioAndroid: false }],
    'expo-screen-orientation',
  ],
  experiments: { typedRoutes: false },
  extra: { serverUrl: SERVER_URL },
};

export default config;
