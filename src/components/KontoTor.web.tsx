// KontoTor.web.tsx — vor der Web-App: ohne Anmeldung kein Blick hinein.
//
// Der Vorhang ist die Höflichkeit; die eigentliche Sperre sind die
// Zugriffsregeln der Datenbank. Registrieren kann man sich nicht.
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { TextInput } from 'react-native';

import { Backdrop } from '@/components/Backdrop';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { KontoFeld } from '@/components/KontoFeld';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { anmelden, kontoStarten, linkAnfordern, nochmalLaden, passwortSetzen, useKonto } from '@/lib/konto.web';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export const PASSWORT_MIN = 8;

export function KontoTor({ children }: { children: React.ReactNode }) {
  const { phase, ladeFehler } = useKonto();
  useEffect(() => kontoStarten(), []);
  if (phase === 'offen') return children;
  return (
    <Rahmen>
      {phase === 'anmelden' && <Anmeldung />}
      {phase === 'passwort' && <NeuesPasswort />}
      {phase === 'fehlt' && (
        <Type variant="body" tone="text2">
          Dieser Bau von Stoa kennt seinen Server nicht. Die Adresse gehört in EXPO_PUBLIC_SUPABASE_URL und
          EXPO_PUBLIC_SUPABASE_ANON_KEY.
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
              <Type variant="label" style={{ color: '#FFFFFF' }}>Erneut versuchen</Type>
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
  const leer = React.Children.toArray(children).length === 0;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Backdrop />
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg }} keyboardShouldPersistTaps="handled">
        {/* Solange nur kurz nachgesehen wird, ob jemand angemeldet ist, bleibt es still. */}
        {!leer && (
          <View style={{ width: '100%', maxWidth: 400, gap: Spacing.lg }}>
            <Type variant="hero" style={{ textAlign: 'center' }}>Stoa</Type>
            <GlassPanel>{children}</GlassPanel>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function Meldung({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <View accessibilityLiveRegion="polite">
      <Type variant="caption" tone="indigo">{text}</Type>
    </View>
  );
}

function Anmeldung() {
  const hinweis = useKonto((s) => s.hinweis);
  const [email, setEmail] = useState('');
  const [passwort, setPasswort] = useState('');
  const [vergessen, setVergessen] = useState(false);
  const [meldung, setMeldung] = useState<string | null>(hinweis);
  const [laeuft, setLaeuft] = useState(false);
  const zweites = useRef<TextInput>(null);
  const bereit = email.includes('@') && (vergessen || passwort.length > 0) && !laeuft;

  const los = async () => {
    if (!bereit) return;
    setLaeuft(true);
    setMeldung(null);
    if (vergessen) {
      const fehler = await linkAnfordern(email);
      setMeldung(fehler ?? 'Gibt es dieses Konto, ist ein Link unterwegs.');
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
      <Meldung text={meldung} />
      <GlassButton accessibilityLabel={vergessen ? 'Link anfordern' : 'Anmelden'} disabled={!bereit} onPress={() => void los()}>
        <Type variant="label" style={{ color: '#FFFFFF' }}>{laeuft ? 'Einen Moment …' : vergessen ? 'Link anfordern' : 'Anmelden'}</Type>
      </GlassButton>
      <PressableScale
        accessibilityLabel={vergessen ? 'Zurück zur Anmeldung' : 'Passwort vergessen'}
        onPress={() => {
          setVergessen(!vergessen);
          setMeldung(null);
        }}
        style={{ alignSelf: 'center', padding: Spacing.xs }}
      >
        <Type variant="caption" tone="teal">{vergessen ? 'Zurück zur Anmeldung' : 'Passwort vergessen'}</Type>
      </PressableScale>
    </View>
  );
}

function NeuesPasswort() {
  const konto = useKonto((s) => s.konto);
  const [passwort, setPasswort] = useState('');
  const [meldung, setMeldung] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const bereit = passwort.length >= PASSWORT_MIN && !laeuft;
  const los = async () => {
    if (!bereit) return;
    setLaeuft(true);
    setMeldung(await passwortSetzen(passwort));
    setLaeuft(false);
  };
  return (
    <View style={{ gap: Spacing.md }}>
      <Type variant="heading">Neues Passwort</Type>
      <Type variant="caption" tone="text3">Für {konto?.email}. Mindestens {PASSWORT_MIN} Zeichen.</Type>
      <KontoFeld label="Neues Passwort" value={passwort} onChangeText={setPasswort} secureTextEntry autoComplete="new-password" autoFocus onSubmitEditing={() => void los()} />
      <Meldung text={meldung} />
      <GlassButton accessibilityLabel="Passwort sichern" disabled={!bereit} onPress={() => void los()}>
        <Type variant="label" style={{ color: '#FFFFFF' }}>{laeuft ? 'Einen Moment …' : 'Sichern und öffnen'}</Type>
      </GlassButton>
    </View>
  );
}
