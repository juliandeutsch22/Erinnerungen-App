// KalenderKarte.web.tsx — den iPhone-Kalender verbinden und einstellen. Der Weg
// führt über iCloud und ein Passwort, das man bei Apple nur für Stoa anlegt.
import { useQuery } from '@tanstack/react-query';
import React, { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { KontoFeld } from '@/components/KontoFeld';
import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Seam } from '@/components/Seam';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { alleInsIphone, icloudTakt, kalenderZeigen, neuesNach, trennen, verbinden } from '@/data/web/icloud.web';
import { icloudZahlen, nurInStoa } from '@/data/web/icloudAbgleich';
import { type IcloudStand, useIcloud, vorgabe } from '@/data/web/icloudTyp';
import { hapticSuccess } from '@/lib/haptics';
import { insBild } from '@/lib/insBild.web';
import { melde, rememberUndo } from '@/lib/undo';
import { useNow } from '@/lib/useToday';
import { useSettings } from '@/theme/settings.store';
import { useListenTon } from '@/theme/useListenTon';
import { Spacing, T } from '@/theme/theme.tokens';

const APPLE = 'https://account.apple.com/account/manage';
const SCHRITTE = [
  'Öffne deinen Apple-Account und dort „Anmeldung und Sicherheit“ → „App-spezifische Passwörter“.',
  'Leg eines an und nenn es „Stoa“. Apple zeigt es nur einmal — kopiere es gleich.',
  'Füge es hier ein, zusammen mit der E-Mail deines Apple-Accounts.',
];

export function icloudSatz(s: IcloudStand, jetzt: number): string {
  const offen = s.offen > 0 ? ` ${s.offen === 1 ? 'Eine Änderung wartet' : `${s.offen} Änderungen warten`} hier und ${s.offen === 1 ? 'geht' : 'gehen'} von selbst hinüber.` : '';
  if (s.problem === 'kennwort') return `Apple nimmt das Passwort nicht mehr an.${offen}`;
  if (s.fortschritt && s.fortschritt.von > 0) return `Termine werden geholt — ${s.fortschritt.da} von ${s.fortschritt.von}.`;
  if (s.problem === 'netz') return `iCloud ist gerade nicht erreichbar.${offen}`;
  if (s.zuletzt === 0) return 'Termine werden geholt …';
  if (s.offen > 0) return 'Wird übertragen …';
  const min = Math.floor((jetzt - s.zuletzt) / 60_000);
  return `Abgeglichen ${min < 1 ? 'gerade eben' : min === 1 ? 'vor einer Minute' : min < 120 ? `vor ${min} Minuten` : `vor ${Math.round(min / 60)} Stunden`}.`;
}

/** Eine Zeile je Kalender: ohne sie sähe ein leerer Kalender aus wie ein kaputter. */
export function kalenderSatz(zahl: { da: number; unlesbar: number } | undefined, luecke: string | undefined): string {
  const da = zahl?.da ?? 0;
  const menge = da === 0 ? 'Bei iCloud ist er leer' : da === 1 ? '1 Termin' : `${da.toLocaleString('de-AT')} Termine`;
  if (luecke) return da === 0 ? `Ließ sich nicht holen (${luecke})` : `${menge}, nicht alles ließ sich holen (${luecke})`;
  return zahl?.unlesbar ? `${menge}, ${zahl.unlesbar} davon unlesbar` : menge;
}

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
      <View style={{ gap: Spacing.sm }}>
        {SCHRITTE.map((s, i) => (
          <View key={s} style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <Type variant="caption" tone="teal" style={{ width: 14 }}>{i + 1}</Type>
            <Type variant="caption" tone="text2" style={{ flex: 1, lineHeight: T.xs * 1.5 }}>{s}</Type>
          </View>
        ))}
        <PressableScale accessibilityRole="link" accessibilityLabel="Apple-Account öffnen" onPress={() => void Linking.openURL(APPLE)} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
          <Type variant="label" tone="teal">Apple-Account öffnen</Type>
        </PressableScale>
      </View>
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

function Verbunden({ stand, nachVorn }: { stand: IcloudStand; nachVorn: () => void }) {
  const jetzt = useNow();
  const ton = useListenTon();
  const aus = useSettings((s) => s.icloudAus);
  const ziel = useSettings((s) => s.neueTermineIn);
  const { data: eigene = [] } = useQuery({ queryKey: ['deviceEvents', 'nurInStoa'], queryFn: nurInStoa });
  const { data: zahlen } = useQuery({ queryKey: ['deviceEvents', 'zahlen'], queryFn: icloudZahlen });
  const [sicher, setSicher] = useState(false);
  const [laeuft, setLaeuft] = useState(false);

  const sichtbar = stand.kalender.filter((k) => !aus.includes(k.id));
  const beschreibbar = sichtbar.filter((k) => k.schreibbar);
  const gilt = ziel === 'stoa' ? 'stoa' : beschreibbar.some((k) => k.id === ziel) ? ziel : (vorgabe(sichtbar) ?? 'stoa');

  const uebernehmen = async () => {
    setLaeuft(true);
    const { zahl, zurueck } = await alleInsIphone();
    setLaeuft(false);
    if (zahl > 0) rememberUndo(zahl === 1 ? 'Ein Termin kommt ins iPhone' : `${zahl} Termine kommen ins iPhone`, zurueck);
  };

  return (
    <>
      <Type variant="caption" tone="text2" style={{ marginTop: 2 }}>{stand.benutzer}</Type>
      <PressableScale accessibilityLabel="iPhone-Kalender jetzt abgleichen" onPress={() => void icloudTakt(true)} style={{ marginTop: Spacing.sm }}>
        <Type variant="caption" tone={stand.problem === 'kennwort' ? 'warning' : 'teal'}>{icloudSatz(stand, jetzt.getTime())}</Type>
      </PressableScale>
      {stand.problem === 'kennwort' && (
        <>
          <Type variant="caption" tone="text2" style={{ marginTop: Spacing.xs, lineHeight: T.xs * 1.5 }}>
            Das geschieht, wenn du es widerrufst oder das Passwort deines Apple-Accounts änderst. Mit einem neuen geht es weiter, wo es aufgehört hat.
          </Type>
          <Maske benutzer={stand.benutzer ?? ''} onFertig={nachVorn} />
        </>
      )}

      <Seam />

      <Type variant="label">Anzeigen</Type>
      {stand.kalender.map((k) => (
        <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: ton(k.farbe ?? '#7E8C5C') }} />
          <View style={{ flex: 1, paddingVertical: Spacing.xs }}>
            <Type variant="body" numberOfLines={1}>{k.name}</Type>
            {zahlen && stand.zuletzt > 0 && (
              <Type variant="caption" tone={stand.luecken[k.id] ? 'warning' : 'text3'}>
                {kalenderSatz(zahlen[k.id], stand.luecken[k.id])}{k.schreibbar ? '' : ' · nur lesen'}
              </Type>
            )}
          </View>
          <Schalter an={!aus.includes(k.id)} accessibilityLabel={`Kalender ${k.name} anzeigen`} onWechsel={() => kalenderZeigen(k.id, aus.includes(k.id))} />
        </View>
      ))}

      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm, lineHeight: T.xs * 1.5 }}>
        Fehlt hier etwas? Tippe in der Kalender-App am iPhone unten auf „Kalender“. Was dort unter „iCloud“ steht, kommt hierher. Was unter „Gmail“ steht, verbindest du gleich darunter bei „Google-Kalender“. Outlook, „Auf meinem iPhone“ und „Abonniert“ erreicht Stoa nicht.
      </Type>

      <Type variant="label" style={{ marginTop: Spacing.md }}>Neue Termine kommen in</Type>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm }}>
        {beschreibbar.map((k) => (
          <Chip key={k.id} label={k.name} active={gilt === k.id} onPress={() => neuesNach(k.id)} />
        ))}
        <Chip label="Stoa" active={gilt === 'stoa'} accessibilityLabel="Stoa, nicht im iPhone" onPress={() => neuesNach('stoa')} />
      </View>
      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm, lineHeight: T.xs * 1.5 }}>
        Was im Stoa-Kalender liegt, siehst du nur hier in der Web-App.
      </Type>

      {eigene.length > 0 && gilt !== 'stoa' && (
        <GlassButton size="sm" variant="secondary" disabled={laeuft} accessibilityLabel="Termine aus Stoa ins iPhone übernehmen" onPress={() => void uebernehmen()} style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}>
          <Type variant="label" tone="teal">{eigene.length === 1 ? 'Einen Termin aus Stoa ins iPhone übernehmen' : `${eigene.length} Termine aus Stoa ins iPhone übernehmen`}</Type>
        </GlassButton>
      )}

      <Seam />

      <PressableScale
        accessibilityLabel={sicher ? 'Wirklich trennen' : 'iPhone-Kalender trennen'}
        disabled={laeuft}
        onPress={() => {
          if (!sicher) return setSicher(true);
          setLaeuft(true);
          void trennen().then((ok) => {
            setLaeuft(false);
            setSicher(false);
            melde(ok ? 'Der iPhone-Kalender ist getrennt. Am iPhone bleibt alles, wie es ist.' : 'Der Server ist gerade nicht erreichbar. Der Kalender ist noch verbunden.');
          });
        }}
        style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}
      >
        <Type variant="label" tone={sicher ? 'danger' : 'text3'}>{sicher ? 'Wirklich trennen? Tippe erneut.' : 'Trennen'}</Type>
      </PressableScale>
    </>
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
        <Verbunden stand={stand} nachVorn={() => insBild(karte)} />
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
