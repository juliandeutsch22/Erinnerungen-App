// KontoKarte.web.tsx — wer angemeldet ist, ob alles beim Server liegt,
// Passwort ändern, abmelden.
import React, { useState } from 'react';
import { View } from 'react-native';

import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { KontoFeld } from '@/components/KontoFeld';
import { PASSWORT_MIN } from '@/components/KontoTor.web';
import { PressableScale } from '@/components/PressableScale';
import { Seam } from '@/components/Seam';
import { Type } from '@/components/Type';
import { type AbgleichStand, useAbgleich } from '@/data/web/abgleich';
import { abmelden, jetztAbgleichen, passwortAendern, useKonto } from '@/lib/konto.web';
import { useNow } from '@/lib/useToday';
import { Spacing, T } from '@/theme/theme.tokens';

export function standSatz(s: AbgleichStand, jetzt: number): string {
  const wartet = s.offen - s.abgelehnt;
  const faul = s.abgelehnt > 0 ? ` ${s.abgelehnt === 1 ? 'Ein Eintrag ließ' : `${s.abgelehnt} Einträge ließen`} sich nicht übertragen und ${s.abgelehnt === 1 ? 'liegt' : 'liegen'} nur in diesem Browser.` : '';
  if (s.problem === 'netz') return `Gerade keine Verbindung.${wartet > 0 ? ` ${wartet === 1 ? 'Eine Änderung wartet' : `${wartet} Änderungen warten`} hier und ${wartet === 1 ? 'geht' : 'gehen'} von selbst hinüber.` : ''}${faul}`;
  if (s.problem === 'anmeldung') return `Die Anmeldung wird erneuert.${faul}`;
  if (wartet > 0 || s.zuletzt === 0) return `Wird übertragen …${faul}`;
  const min = Math.floor((jetzt - s.zuletzt) / 60_000);
  return `${faul ? 'Alles andere' : 'Alles'} ist gesichert — zuletzt abgeglichen ${min < 1 ? 'gerade eben' : min === 1 ? 'vor einer Minute' : `vor ${min} Minuten`}.${faul}`;
}

export function KontoKarte() {
  const konto = useKonto((s) => s.konto);
  const stand = useAbgleich();
  const jetzt = useNow();
  const [aendern, setAendern] = useState(false);
  const [alt, setAlt] = useState('');
  const [neu, setNeu] = useState('');
  const [meldung, setMeldung] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [offen, setOffen] = useState<number | null>(null);

  const sichern = async () => {
    if (alt.length === 0 || neu.length < PASSWORT_MIN || laeuft) return;
    setLaeuft(true);
    const fehler = await passwortAendern(alt, neu);
    setLaeuft(false);
    setMeldung(fehler ?? 'Dein neues Passwort gilt ab jetzt.');
    if (fehler) return;
    setAendern(false);
    setAlt('');
    setNeu('');
  };

  return (
    <GlassPanel>
      <Type variant="heading" style={{ fontSize: T.lg + 2, lineHeight: (T.lg + 2) * 1.25 }}>Konto</Type>
      <Type variant="caption" tone="text2" style={{ marginTop: 2 }}>{konto?.email}</Type>
      <PressableScale accessibilityLabel="Jetzt abgleichen" onPress={() => void jetztAbgleichen()} style={{ marginTop: Spacing.sm }}>
        <Type variant="caption" tone="teal">{standSatz(stand, jetzt.getTime())}</Type>
      </PressableScale>

      <Seam />

      {aendern ? (
        <View style={{ gap: Spacing.sm }}>
          <KontoFeld label="Bisheriges Passwort" value={alt} onChangeText={setAlt} secureTextEntry autoComplete="current-password" />
          <KontoFeld label={`Neues Passwort (mindestens ${PASSWORT_MIN} Zeichen)`} value={neu} onChangeText={setNeu} secureTextEntry autoComplete="new-password" onSubmitEditing={() => void sichern()} />
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <GlassButton size="sm" accessibilityLabel="Neues Passwort sichern" disabled={alt.length === 0 || neu.length < PASSWORT_MIN || laeuft} onPress={() => void sichern()}>
              <Type variant="label" style={{ color: '#FFFFFF' }}>Sichern</Type>
            </GlassButton>
            <GlassButton size="sm" variant="secondary" accessibilityLabel="Passwort doch nicht ändern" onPress={() => { setAendern(false); setMeldung(null); }}>
              <Type variant="label" tone="teal">Abbrechen</Type>
            </GlassButton>
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
          <GlassButton size="sm" variant="secondary" accessibilityLabel="Passwort ändern" onPress={() => { setAendern(true); setMeldung(null); }}>
            <Type variant="label" tone="teal">Passwort ändern</Type>
          </GlassButton>
          <GlassButton
            size="sm"
            variant="secondary"
            tone="indigo"
            accessibilityLabel="Abmelden"
            disabled={laeuft}
            onPress={() => {
              setLaeuft(true);
              void abmelden(offen !== null).then((n) => {
                setLaeuft(false);
                setOffen(n > 0 ? n : null);
              });
            }}
          >
            <Type variant="label" tone="indigo">{offen !== null ? 'Trotzdem abmelden' : 'Abmelden'}</Type>
          </GlassButton>
        </View>
      )}
      {offen !== null && (
        <Type variant="caption" tone="indigo" style={{ marginTop: Spacing.sm }}>
          {offen === 1 ? 'Eine Änderung ist' : `${offen} Änderungen sind`} noch nicht beim Server und {offen === 1 ? 'ginge' : 'gingen'} beim Abmelden verloren.
        </Type>
      )}
      {meldung && <Type variant="caption" tone="text2" style={{ marginTop: Spacing.sm }}>{meldung}</Type>}
      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>
        Dein Bestand liegt in deinem Konto; hier ist eine Arbeitskopie, die auch ohne Internet trägt. Abmelden nimmt sie aus diesem Browser.
      </Type>
    </GlassPanel>
  );
}
