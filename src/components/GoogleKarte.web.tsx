// GoogleKarte.web.tsx — Google-Kalender verbinden und einstellen. Der Weg führt
// über die Privatadresse, die Google jedem Kalender gibt: nur zum Lesen.
import React, { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { KontoFeld } from '@/components/KontoFeld';
import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Seam } from '@/components/Seam';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { googleTakt, googleTrennen, googleVerbinden } from '@/data/web/google.web';
import { googleFarbe, type GoogleKalender, useGoogle } from '@/data/web/googleTyp';
import { kalenderZeigen } from '@/data/web/icloud.web';
import { hapticSuccess } from '@/lib/haptics';
import { insBild } from '@/lib/insBild.web';
import { melde } from '@/lib/undo';
import { useNow } from '@/lib/useToday';
import { useSettings } from '@/theme/settings.store';
import { useListenTon } from '@/theme/useListenTon';
import { Spacing, T } from '@/theme/theme.tokens';

const GOOGLE = 'https://calendar.google.com/calendar/u/0/r/settings';
const SCHRITTE = [
  'Öffne am Computer die Einstellungen von Google Kalender. Die Google-App am iPhone zeigt die Adresse nicht.',
  'Wähle links unter „Einstellungen für meine Kalender“ deinen Kalender und dann „Kalender integrieren“.',
  'Kopiere die „Privatadresse im iCal-Format“ und füge sie hier ein. Für jeden weiteren Kalender geht das genauso.',
];

export function googleSatz(k: GoogleKalender, jetzt: number): string {
  if (k.problem === 'adresse') return 'Google kennt die Adresse nicht mehr. Füge die neue unten ein.';
  if (k.problem === 'gross') return 'Zu groß: Stoa fasst bis zu 15 MB.';
  if (k.zuletzt === 0) return k.problem ? 'Google ist gerade nicht erreichbar.' : 'Termine werden geholt …';
  const menge = k.zahl === 0 ? 'Bei Google ist er leer' : k.zahl === 1 ? '1 Termin' : `${k.zahl.toLocaleString('de-AT')} Termine`;
  const min = Math.floor((jetzt - k.zuletzt) / 60_000);
  const wann = min < 1 ? 'gerade eben' : min === 1 ? 'vor einer Minute' : min < 120 ? `vor ${min} Minuten` : `vor ${Math.round(min / 60)} Stunden`;
  return `${menge} · geholt ${wann}`;
}

function Maske({ onFertig, onAbbrechen }: { onFertig: () => void; onAbbrechen: () => void }) {
  const [adresse, setAdresse] = useState('');
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const bereit = adresse.trim().length > 0 && !laeuft;

  const los = async () => {
    if (!bereit) return;
    setLaeuft(true);
    setFehler(null);
    const f = await googleVerbinden(adresse);
    setLaeuft(false);
    if (f) return setFehler(f);
    hapticSuccess();
    melde('Der Google-Kalender ist verbunden.');
    setAdresse('');
    onFertig();
  };

  return (
    <View style={{ gap: Spacing.md, paddingTop: Spacing.md }}>
      <View style={{ gap: Spacing.sm }}>
        {SCHRITTE.map((s, i) => (
          <View key={s} style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <Type variant="caption" tone="teal" style={{ width: 14 }}>{i + 1}</Type>
            <Type variant="caption" tone="text2" style={{ flex: 1, lineHeight: T.xs * 1.5 }}>{s}</Type>
          </View>
        ))}
        <PressableScale accessibilityRole="link" accessibilityLabel="Google Kalender öffnen" onPress={() => void Linking.openURL(GOOGLE)} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
          <Type variant="label" tone="teal">Google Kalender öffnen</Type>
        </PressableScale>
      </View>
      <KontoFeld label="Privatadresse im iCal-Format" value={adresse} onChangeText={setAdresse} placeholder="https://calendar.google.com/calendar/ical/…" keyboardType="url" autoCapitalize="none" autoCorrect={false} autoComplete="off" onSubmitEditing={() => void los()} />
      {fehler && <Type variant="caption" tone="danger" accessibilityRole="alert">{fehler}</Type>}
      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        <GlassButton size="sm" accessibilityLabel="Google-Kalender hinzufügen" disabled={!bereit} onPress={() => void los()}>
          <Type variant="label" tone="auf">{laeuft ? 'Wird verbunden …' : 'Hinzufügen'}</Type>
        </GlassButton>
        <GlassButton size="sm" variant="secondary" accessibilityLabel="Doch nicht hinzufügen" onPress={onAbbrechen}>
          <Type variant="label" tone="teal">Abbrechen</Type>
        </GlassButton>
      </View>
      <Type variant="caption" tone="text3" style={{ lineHeight: T.xs * 1.5 }}>
        Wer die Adresse kennt, kann den Kalender lesen. Sie liegt auf Stoas Server und kommt nie in den Browser zurück. Bei Google kannst du sie jederzeit zurücksetzen.
      </Type>
    </View>
  );
}

function Zeile({ k, farbe }: { k: GoogleKalender; farbe: string }) {
  const jetzt = useNow();
  const an = useSettings((s) => !s.icloudAus.includes(k.id));
  const [sicher, setSicher] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const entfernen = async () => {
    if (!sicher) return setSicher(true);
    setLaeuft(true);
    const ok = await googleTrennen(k.id);
    setLaeuft(false);
    setSicher(false);
    melde(ok ? `„${k.name}“ ist entfernt. Bei Google bleibt alles, wie es ist.` : 'Der Server ist gerade nicht erreichbar. Der Kalender ist noch verbunden.');
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: farbe }} />
      <View style={{ flex: 1, paddingVertical: Spacing.xs }}>
        <Type variant="body" numberOfLines={1}>{k.name}</Type>
        <Type variant="caption" tone={k.problem ? 'warning' : 'text3'}>{googleSatz(k, jetzt.getTime())}</Type>
        <PressableScale accessibilityLabel={sicher ? `${k.name} wirklich entfernen` : `${k.name} entfernen`} disabled={laeuft} onPress={() => void entfernen()} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
          <Type variant="caption" tone={sicher ? 'danger' : 'text3'}>{sicher ? 'Wirklich entfernen? Tippe erneut.' : 'Entfernen'}</Type>
        </PressableScale>
      </View>
      <Schalter an={an} accessibilityLabel={`Kalender ${k.name} anzeigen`} onWechsel={() => kalenderZeigen(k.id, !an)} />
    </View>
  );
}

export function GoogleKarte() {
  const kalender = useGoogle((s) => s.kalender);
  const laeuft = useGoogle((s) => s.laeuft);
  const ton = useListenTon();
  const [offen, setOffen] = useState(false);
  const karte = useRef<View>(null);
  const zu = () => {
    setOffen(false);
    insBild(karte);
  };
  const da = kalender.length > 0;
  return (
    <GlassPanel>
      <View ref={karte} />
      <Type variant="heading" style={{ fontSize: T.lg + 2, lineHeight: (T.lg + 2) * 1.25 }}>Google-Kalender</Type>
      <Type variant="caption" tone="text2" style={{ marginTop: 2, lineHeight: T.xs * 1.5 }}>
        Zeigt deine Termine von Google (am iPhone stehen sie unter „Gmail“) überall in Stoa. Ändern kannst du sie weiter in Google oder am iPhone, hier sind sie nur zum Lesen.
      </Type>
      {da && (
        <>
          <PressableScale accessibilityLabel="Google-Kalender jetzt abgleichen" disabled={laeuft} onPress={() => void googleTakt(true)} style={{ marginTop: Spacing.sm, alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
            <Type variant="label" tone="teal">{laeuft ? 'Wird abgeglichen …' : 'Jetzt abgleichen'}</Type>
          </PressableScale>
          <Seam />
          <Type variant="label">Anzeigen</Type>
          {kalender.map((k, i) => <Zeile key={k.id} k={k} farbe={ton(googleFarbe(i))} />)}
        </>
      )}
      <Klapp offen={!offen}>
        <GlassButton size="sm" variant="secondary" accessibilityLabel={da ? 'Weiteren Google-Kalender verbinden' : 'Google-Kalender verbinden'} onPress={() => setOffen(true)} style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}>
          <Type variant="label" tone="teal">{da ? 'Kalender hinzufügen' : 'Verbinden'}</Type>
        </GlassButton>
      </Klapp>
      <Klapp offen={offen}>
        <Maske onFertig={zu} onAbbrechen={zu} />
      </Klapp>
    </GlassPanel>
  );
}
