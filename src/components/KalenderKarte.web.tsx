// KalenderKarte.web.tsx — den iPhone-Kalender verbinden und einstellen. Der Weg
// führt über iCloud und ein Passwort, das man bei Apple nur für Stoa anlegt.
import React, { useRef, useState } from 'react';
import { View } from 'react-native';

import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { KontoFeld } from '@/components/KontoFeld';
import { type Schritt, Schritte } from '@/components/Schritte';
import { Type } from '@/components/Type';
import { VerbundeneKalender } from '@/components/VerbundeneKalender.web';
import { Klapp } from '@/components/Zeile';
import { icloud, verbinden } from '@/data/web/icloud.web';
import { icloudAbgleich } from '@/data/web/icloudAbgleich';
import { useIcloud } from '@/data/web/icloudTyp';
import { hapticSuccess } from '@/lib/haptics';
import { insBild } from '@/lib/insBild.web';
import { melde } from '@/lib/undo';
import { Spacing, T } from '@/theme/theme.tokens';

const SCHRITTE: Schritt[] = [
  { text: 'Öffne deinen Apple-Account und dort „Anmeldung und Sicherheit“ → „App-spezifische Passwörter“.', wege: [{ name: 'Apple-Account öffnen', ziel: 'https://account.apple.com/account/manage' }] },
  { text: 'Leg eines an und nenn es „Stoa“. Apple zeigt es nur einmal — kopiere es gleich.' },
  { text: 'Füge es hier ein, zusammen mit der E-Mail deines Apple-Accounts.' },
];

function Maske({ benutzer, onFertig, onAbbrechen }: { benutzer: string; onFertig: () => void; onAbbrechen?: () => void }) {
  const [email, setEmail] = useState(benutzer);
  const [kennwort, setKennwort] = useState('');
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const bereit = /\S+@\S+/.test(email) && kennwort.trim().length > 0 && !laeuft;

  const los = async () => {
    if (!bereit) return;
    setLaeuft(true);
    setFehler(null);
    const f = await verbinden(email, kennwort);
    setLaeuft(false);
    if (f) return setFehler(f);
    hapticSuccess();
    melde('Dein iPhone-Kalender ist verbunden.');
    onFertig();
  };

  return (
    <View style={{ gap: Spacing.md, paddingTop: Spacing.md }}>
      <Schritte liste={SCHRITTE} />
      <KontoFeld label="E-Mail deines Apple-Accounts" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="off" />
      <KontoFeld label="App-spezifisches Passwort" value={kennwort} onChangeText={setKennwort} placeholder="xxxx-xxxx-xxxx-xxxx" secureTextEntry autoComplete="off" onSubmitEditing={() => void los()} />
      {fehler && <Type variant="caption" tone="danger" accessibilityRole="alert">{fehler}</Type>}
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        <GlassButton size="sm" accessibilityLabel="Verbinden" disabled={!bereit} onPress={() => void los()}>
          <Type variant="label" tone="auf">{laeuft ? 'Wird verbunden …' : 'Verbinden'}</Type>
        </GlassButton>
        {onAbbrechen && (
          <GlassButton size="sm" variant="secondary" accessibilityLabel="Doch nicht verbinden" onPress={onAbbrechen}>
            <Type variant="label" tone="teal">Abbrechen</Type>
          </GlassButton>
        )}
      </View>
      <Type variant="caption" tone="text3" style={{ lineHeight: T.xs * 1.5 }}>
        Das Passwort liegt auf Stoas Server, kommt nie in den Browser zurück und dient nur deinem Kalender. Bei Apple kannst du es jederzeit widerrufen.
      </Type>
    </View>
  );
}

export function KalenderKarte() {
  const stand = useIcloud();
  const [offen, setOffen] = useState(false);
  const karte = useRef<View>(null);
  const zu = () => {
    setOffen(false);
    insBild(karte);
  };
  return (
    <GlassPanel>
      <View ref={karte} />
      <Type variant="heading" style={{ fontSize: T.lg + 2, lineHeight: (T.lg + 2) * 1.25 }}>iPhone-Kalender</Type>
      {stand.benutzer !== null ? (
        <VerbundeneKalender
          stand={{ ...stand, benutzer: stand.benutzer }}
          abgleich={icloudAbgleich}
          was="iPhone-Kalender"
          dort="iCloud"
          abgewiesen="Apple nimmt das Passwort nicht mehr an."
          onAbgleichen={() => void icloud.takt(true)}
          onTrennen={icloud.trennen}
          getrennt="Der iPhone-Kalender ist getrennt. Am iPhone bleibt alles, wie es ist."
          erneuern={
            <>
              <Type variant="caption" tone="text2" style={{ marginTop: Spacing.xs, lineHeight: T.xs * 1.5 }}>
                Das geschieht, wenn du es widerrufst oder das Passwort deines Apple-Accounts änderst. Mit einem neuen geht es weiter, wo es aufgehört hat.
              </Type>
              <Maske benutzer={stand.benutzer} onFertig={() => insBild(karte)} />
            </>
          }
          hinweis="Fehlt hier etwas? Tippe in der Kalender-App am iPhone unten auf „Kalender“. Was dort unter „iCloud“ steht, kommt hierher. Was unter „Gmail“ steht, verbindest du gleich darunter bei „Google-Kalender“. Outlook, „Auf meinem iPhone“ und „Abonniert“ erreicht Stoa nicht."
        />
      ) : (
        <>
          <Type variant="caption" tone="text2" style={{ marginTop: 2, lineHeight: T.xs * 1.5 }}>
            Zeigt die Termine deines iPhones hier und bringt deine Änderungen dorthin. Das läuft über iCloud: Am iPhone muss unter Einstellungen → dein Name → iCloud der Kalender eingeschaltet sein. Kalender von Google verbindest du gleich darunter; Outlook erreicht Stoa nicht.
          </Type>
          <Klapp offen={!offen}>
            <GlassButton size="sm" variant="secondary" accessibilityLabel="iPhone-Kalender verbinden" onPress={() => setOffen(true)} style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}>
              <Type variant="label" tone="teal">Verbinden</Type>
            </GlassButton>
          </Klapp>
          <Klapp offen={offen}>
            <Maske benutzer="" onFertig={zu} onAbbrechen={zu} />
          </Klapp>
        </>
      )}
    </GlassPanel>
  );
}
