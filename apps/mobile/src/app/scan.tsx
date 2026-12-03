import { ROOM_CODE_LENGTH } from '@fronto/shared';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import React, { useRef } from 'react';
import { View } from 'react-native';
import { haptic } from '../haptics';
import { Button, Screen, Txt } from '../ui/kit';
import { colors, radius, space } from '../ui/theme';

/** Extrait un code salon d'un QR (fronto://join/CODE ou https://…/join/CODE ou code brut). */
export function parseJoinCode(data: string): string | null {
  const m = /join\/([A-Za-z0-9]{5})/.exec(data) ?? /^([A-Za-z0-9]{5})$/.exec(data.trim());
  return m ? m[1]!.toUpperCase() : null;
}

export default function Scan() {
  const [perm, request] = useCameraPermissions();
  const done = useRef(false);

  if (!perm) return <Screen>{null}</Screen>;
  if (!perm.granted) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: space.lg }}>
          <Txt size={64} center>
            📷
          </Txt>
          <Txt weight="bold" size={24} center>
            Accès à la caméra
          </Txt>
          <Txt color={colors.textDim} center>
            La caméra sert uniquement à scanner le QR code du salon. Tu peux aussi taper le code à la main.
          </Txt>
          {perm.canAskAgain ? <Button big title="Autoriser la caméra" onPress={request} /> : <Txt color={colors.warning} center>Autorise la caméra dans les réglages Android.</Txt>}
          <Button variant="secondary" title="Saisir le code" onPress={() => router.replace('/join')} />
        </View>
      </Screen>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={{ flex: 1 }}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (done.current) return;
          const code = parseJoinCode(data);
          if (code && code.length === ROOM_CODE_LENGTH) {
            done.current = true;
            haptic('select');
            router.replace({ pathname: '/join/[code]', params: { code } });
          }
        }}
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 240, height: 240, borderRadius: radius.lg, borderWidth: 4, borderColor: colors.primary }} />
        <Txt weight="semibold" style={{ marginTop: space.lg }}>
          Vise le QR code de l’hôte
        </Txt>
      </View>
      <View style={{ position: 'absolute', bottom: 40, left: 24, right: 24 }}>
        <Button variant="secondary" title="Annuler" onPress={() => router.back()} />
      </View>
    </View>
  );
}
