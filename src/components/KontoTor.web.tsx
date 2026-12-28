// KontoTor.web.tsx — vor der Web-App: ohne Anmeldung kein Blick hinein.
//
// Der Vorhang ist die Höflichkeit; die eigentliche Sperre sind die
// Zugriffsregeln der Datenbank. Registrieren kann man sich nicht.
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import type { TextInput } from 'react-native';

import { Backdrop } from '@/components/Backdrop';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { Lot } from '@/components/Lot';
import { KontoFeld } from '@/components/KontoFeld';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { anmelden, kontoStarten, linkAnfordern, nochmalLaden, useKonto } from '@/lib/konto.web';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export const PASSWORT_MIN = 8;
const LINK_UNTERWEGS = 'Gibt es dieses Konto, ist ein Link unterwegs.';

export function KontoTor({ children }: { children: React.ReactNode }) {
  const { phase, ladeFehler } = useKonto();
  useEffect(() => kontoStarten(), []);
  if (phase === 'offen') return children;
  return (
    <Rahmen>
      {phase === 'anmelden' && <Anmeldung />}
      {phase === 'fehlt' && (
        <Type variant="body" tone="text2">
          Dieser Bau von Stoa kennt seinen Server nicht. Die Angaben gehören in EXPO_PUBLIC_FIREBASE_API_KEY,
          EXPO_PUBLIC_FIREBASE_PROJECT_ID und EXPO_PUBLIC_FIREBASE_BUCKET.
        </Type>
      )}
      {phase === 'laden' &&
        (ladeFehler ? (
          <View style={{ gap: Spacing.md }}>
            <Type variant="body" tone="text2">
              {ladeFehler === 'netz'
                ? 'Dein Bestand ließ sich nicht laden. Für das erste Öffnen auf diesem Gerät braucht Stoa Internet.'
                : 'Dieser Browser lässt Stoa gerade nichts ablegen — der Speicher ist voll oder das Fenster privat. In deinem Konto ist alles unverändert da.'}
            </Type>
            <GlassButton accessibilityLabel="Erneut versuchen" onPress={nochmalLaden}>
              <Type variant="label" tone="auf">Erneut versuchen</Type>
            </GlassButton>
          </View>
        ) : (
          <Type variant="body" tone="text2">Dein Bestand wird geladen …</Type>
        ))}
    </Rahmen>
  );
}

function Rahmen({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const breit = useWindowDimensions().width >= 900;
  // Solange nur kurz nachgesehen wird, ob jemand angemeldet ist, bleibt es still.
  const leer = React.Children.toArray(children).length === 0;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      {!leer && (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {breit && <Buehne />}
          <ScrollView
            style={{ flex: 1, backgroundColor: breit ? colors.bg2 : 'transparent', borderLeftWidth: breit ? 1 : 0, borderColor: colors.border }}
            contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.md }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ width: '100%', maxWidth: 400, gap: Spacing.lg }}>
              {!breit && <Marke />}
              {breit ? children : <GlassPanel>{children}</GlassPanel>}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function Marke() {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm + 2 }}>
      <Lot color={colors.teal} faden={8} />
      <Type variant="hero">Stoa</Type>
    </View>
  );
}

/** Links auf breiten Schirmen: ein Lot, das vom oberen Rand herabhängt. */
function Buehne() {
  const colors = useColors();
  return (
    <View style={{ flex: 1.1, padding: Spacing.xxl, justifyContent: 'space-between' }}>
      <Marke />
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: 1.5, height: 260, backgroundColor: colors.teal }} />
        <View style={{ marginTop: -2, transform: [{ scale: 6 }], transformOrigin: 'top' }}>
          <Lot color={colors.teal} />
        </View>
      </View>
      <Type variant="heading" style={{ maxWidth: 360 }}>Ein ruhiger Ort für Erinnerungen, Termine und Notizen.</Type>
    </View>
  );
}

function Meldung({ text, ton = 'danger' }: { text: string | null; ton?: 'danger' | 'text2' }) {
  if (!text) return null;
  return (
    <View accessibilityLiveRegion="polite">
      <Type variant="caption" tone={ton}>{text}</Type>
    </View>
  );
}

function Anmeldung() {
  const [email, setEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [vergessen, setVergessen] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const zweites = useRef<TextInput>(null);
  const bereit = email.includes('@') && (vergessen || passwort.length > 0) && !laeuft;

  const los = async () => {
    if (!bereit) return;
    setLaeuft(true);
    setMeldung(null);
    if (vergessen) {
      const fehler = await linkAnfordern(email);
      setMeldung(fehler ?? LINK_UNTERWEGS);
    } else {
      const fehler = await anmelden(email, passwort);
      setMeldung(fehler);
    }
    setLaeuft(false);
  };

  return (
    <View style={{ gap: Spacing.md }}>
      <Type variant="heading">{vergessen ? 'Passwort vergessen' : 'Anmelden'}</Type>
      {vergessen && <Type variant="caption" tone="text3">Du bekommst eine Mail mit einem Link, über den du ein neues Passwort setzt.</Type>}
      <KontoFeld
        label="E-Mail"
        value={email}
        onChangeText={setEmail}
        inputMode="email"
        autoComplete="username"
        autoFocus
        submitBehavior="submit"
        onSubmitEditing={() => (vergessen ? void los() : zweites.current?.focus())}
      />
      {!vergessen && (
        <KontoFeld label="Passwort" ref={zweites} value={passwort} onChangeText={setPasswort} secureTextEntry autoComplete="current-password" onSubmitEditing={() => void los()} />
      )}
      <Meldung text={meldung} ton={meldung === LINK_UNTERWEGS ? 'text2' : 'danger'} />
      <GlassButton accessibilityLabel={vergessen ? 'Link anfordern' : 'Anmelden'} disabled={!bereit} onPress={() => void los()}>
        <Type variant="label" tone="auf">{laeuft ? 'Einen Moment …' : vergessen ? 'Link anfordern' : 'Anmelden'}</Type>
      </GlassButton>
      <PressableScale
        accessibilityLabel={vergessen ? 'Zurück zur Anmeldung' : 'Passwort vergessen'}
        onPress={() => {
          setVergessen(!vergessen);
          setMeldung(null);
        }}
        style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.md }}
      >
        <Type variant="label" tone="teal">{vergessen ? 'Zurück zur Anmeldung' : 'Passwort vergessen'}</Type>
      </PressableScale>
    </View>
  );
}
