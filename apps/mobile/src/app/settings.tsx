import { DEFAULT_TILT_CONFIG, TILT_LIMITS, type TiltConfig } from '@fronto/shared';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Pressable, ScrollView, TextInput } from 'react-native';
import { APP_VERSION, DEFAULT_SERVER_URL, getServerUrl } from '../config';
import { reconnect } from '../net/client';
import { useApp } from '../store/app';
import { colors, fonts, radius, space } from '../ui/theme';
import { Button, Card, Row, Screen, Toggle, Txt } from '../ui/kit';

type Key = keyof typeof TILT_LIMITS;
const SLIDERS: { key: Key; label: string; unit: string; step: number }[] = [
  { key: 'downThresholdDeg', label: 'Seuil « bonne réponse » (bas)', unit: '°', step: 5 },
  { key: 'upThresholdDeg', label: 'Seuil « passer » (haut)', unit: '°', step: 5 },
  { key: 'rearmThresholdDeg', label: 'Retour au neutre', unit: '°', step: 5 },
  { key: 'holdMs', label: 'Maintien avant validation', unit: ' ms', step: 20 },
  { key: 'cooldownMs', label: 'Délai entre deux mots', unit: ' ms', step: 100 },
  { key: 'immunityMs', label: 'Immunité nouveau mot', unit: ' ms', step: 100 },
];

function Stepper({ label, value, unit, onChange, min, max, step }: { label: string; value: number; unit: string; onChange: (v: number) => void; min: number; max: number; step: number }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm }}>
      <Txt style={{ flex: 1 }} size={15}>
        {label}
      </Txt>
      <Row style={{ alignItems: 'center' }} gap={space.md}>
        <Pressable accessibilityLabel={`Diminuer ${label}`} hitSlop={10} onPress={() => onChange(clamp(value - step))}>
          <Txt size={26} weight="bold" color={colors.primary}>−</Txt>
        </Pressable>
        <Txt weight="bold" style={{ minWidth: 70, textAlign: 'center' }}>
          {value}
          {unit}
        </Txt>
        <Pressable accessibilityLabel={`Augmenter ${label}`} hitSlop={10} onPress={() => onChange(clamp(value + step))}>
          <Txt size={26} weight="bold" color={colors.primary}>+</Txt>
        </Pressable>
      </Row>
    </Row>
  );
}

export default function Settings() {
  const prefs = useApp((s) => s.prefs);
  const setPrefs = useApp((s) => s.setPrefs);
  const conn = useApp((s) => s.conn);
  const myTilt = useApp((s) => s.myTiltProfile);
  const [url, setUrl] = useState(prefs.serverUrl ?? '');
  const tilt: TiltConfig = { ...DEFAULT_TILT_CONFIG, ...prefs.tilt };

  const applyUrl = (v: string) => {
    setPrefs({ serverUrl: v.trim() || undefined });
    reconnect();
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: space.xxxl, gap: space.lg }}>
        <Row style={{ alignItems: 'center', marginTop: space.md }}>
          <Pressable accessibilityLabel="Retour" onPress={() => router.back()} hitSlop={16}>
            <Txt size={28}>←</Txt>
          </Pressable>
          <Txt size={28} weight="bold">Réglages</Txt>
        </Row>

        <Card>
          <Txt weight="bold" size={18} style={{ marginBottom: space.sm }}>Jeu</Txt>
          <Toggle label="Sons" value={prefs.soundEnabled} onChange={(v) => setPrefs({ soundEnabled: v })} />
          <Toggle label="Vibrations" value={prefs.hapticsEnabled} onChange={(v) => setPrefs({ hapticsEnabled: v })} />
          <Toggle label="Mode boutons uniquement" hint="Accessibilité : pas de capteurs, on répond avec deux grands boutons." value={prefs.buttonsOnly} onChange={(v) => setPrefs({ buttonsOnly: v })} />
          <Toggle label="Zones tactiles en secours" hint="Toucher le haut/bas de l'écran en plus de l'inclinaison." value={prefs.tapZones} onChange={(v) => setPrefs({ tapZones: v })} />
        </Card>

        <Card>
          <Txt weight="bold" size={18}>Sensibilité de l'inclinaison</Txt>
          <Txt size={13} color={colors.textDim} style={{ marginBottom: space.sm }}>
            {myTilt ? `Profil calibré : bas ${myTilt.downThresholdDeg}° / haut ${myTilt.upThresholdDeg}° (prioritaire sur les seuils ci-dessous).` : "Pas encore calibré : la calibration se fait au début de chaque partie."}
          </Txt>
          {SLIDERS.map((s) => (
            <Stepper key={s.key} label={s.label} unit={s.unit} step={s.step} min={TILT_LIMITS[s.key][0]} max={TILT_LIMITS[s.key][1]} value={tilt[s.key]} onChange={(v) => setPrefs({ tilt: { ...prefs.tilt, [s.key]: v } })} />
          ))}
          <Row style={{ marginTop: space.sm }}>
            <Button variant="secondary" title="Valeurs par défaut" onPress={() => setPrefs({ tilt: {} })} />
            <Button variant="secondary" title="Tester les capteurs" onPress={() => router.push('/sensors')} />
          </Row>
        </Card>

        <Card>
          <Txt weight="bold" size={18}>Serveur</Txt>
          <Txt size={13} color={colors.textDim}>
            Actuel : {getServerUrl()} — {conn === 'connected' ? '🟢 connecté' : conn === 'connecting' ? '🟡 connexion…' : '🔴 hors ligne'}
          </Txt>
          <TextInput
            accessibilityLabel="URL du serveur"
            value={url}
            onChangeText={setUrl}
            placeholder={DEFAULT_SERVER_URL}
            placeholderTextColor={colors.textMute}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={{ marginTop: space.sm, backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, color: '#fff', fontFamily: fonts.regular, fontSize: 15, padding: space.md }}
          />
          <Row style={{ marginTop: space.sm }}>
            <Button variant="secondary" title="Appliquer" onPress={() => applyUrl(url)} />
            <Button variant="ghost" title="Par défaut" onPress={() => { setUrl(''); applyUrl(''); }} />
          </Row>
          <Txt size={12} color={colors.textMute} style={{ marginTop: space.sm }}>
            Tous les joueurs d'une partie doivent utiliser le même serveur.
          </Txt>
        </Card>

        <Card>
          <Txt weight="bold" size={18}>À propos</Txt>
          <Txt color={colors.textDim}>FRONTO v{APP_VERSION}</Txt>
          <Button variant="ghost" title="Revoir le tutoriel" onPress={() => { setPrefs({ onboardingDone: false }); router.replace('/'); }} />
          <Button variant="ghost" title="Signaler un problème" onPress={() => void Linking.openURL('https://github.com/ANSTV1612/fronto/issues')} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
