// GoogleKontoTeil.web.tsx — der Teil der Google-Karte mit Anmeldung: einrichten,
// anmelden, danach dieselben Einstellungen wie beim iPhone-Kalender.
import { useQuery } from '@tanstack/react-query';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';

import { GlassButton } from '@/components/GlassButton';
import { KontoFeld } from '@/components/KontoFeld';
import { PressableScale } from '@/components/PressableScale';
import { Schritte } from '@/components/Schritte';
import { Type } from '@/components/Type';
import { VerbundeneKalender } from '@/components/VerbundeneKalender.web';
import { Klapp } from '@/components/Zeile';
import { ausDatei, googleAnmelden, googleKonto, googleKontoAbgleich, zugangsstand } from '@/data/web/googleKonto.web';
import { useGoogleKonto } from '@/data/web/googleKontoTyp';
import { insBild } from '@/lib/insBild.web';
import { melde } from '@/lib/undo';
import { Spacing, T } from '@/theme/theme.tokens';

const CLOUD = 'https://console.cloud.google.com';

function useAnmelden() {
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const los = async (zugang: { id: string; geheim: string } | null) => {
    setLaeuft(true);
    setFehler(null);
    // Als App am Home-Bildschirm bleibt diese Seite offen, während Google darüber
    // liegt: der Knopf muss danach wieder gehen.
    setFehler(await googleAnmelden(zugang));
    setLaeuft(false);
  };
  return { fehler, laeuft, los };
}

function Einrichtung({ rueckweg, onAbbrechen }: { rueckweg: string; onAbbrechen: () => void }) {
  const [id, setId] = useState('');
  const [geheim, setGeheim] = useState('');
  const { fehler, laeuft, los } = useAnmelden();
  const bereit = id.trim().length > 0 && geheim.trim().length > 0 && !laeuft;
  const uebernehmen = (wert: string, sonst: (w: string) => void) => {
    const datei = ausDatei(wert);
    if (!datei) return sonst(wert);
    setId(datei.id);
    setGeheim(datei.geheim);
  };
  const kopieren = () =>
    navigator.clipboard.writeText(rueckweg).then(() => melde('Die Adresse ist kopiert.'), () => melde('Kopieren ging nicht. Markiere die Adresse von Hand.'));

  return (
    <View style={{ gap: Spacing.md, paddingTop: Spacing.md }}>
      <Type variant="caption" tone="text2" style={{ lineHeight: T.xs * 1.5 }}>Das machst du einmal, am besten am Computer.</Type>
      <Schritte
        liste={[
          { text: 'Melde dich bei Google mit dem Konto an, dem der Kalender gehört, und öffne die Einrichtung. Lass dort ein neues Projekt anlegen.', wege: [{ name: 'Einrichtung öffnen', ziel: `${CLOUD}/auth/overview/personal` }] },
          {
            text: 'Wähle als Anwendungstyp „Webanwendung“ (Web application) und trage als „Autorisierte Weiterleitungs-URI“ (Authorized redirect URI) genau das ein:',
            mehr: (
              <View style={{ paddingVertical: Spacing.xs }}>
                <Type variant="caption" selectable style={{ lineHeight: T.xs * 1.5, wordBreak: 'break-all' } as object}>{rueckweg}</Type>
                <PressableScale accessibilityLabel="Adresse kopieren" onPress={() => void kopieren()} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
                  <Type variant="label" tone="teal">Adresse kopieren</Type>
                </PressableScale>
              </View>
            ),
          },
          { text: 'Schließ ab und lade die JSON-Datei herunter. Google zeigt den Clientschlüssel nur dieses eine Mal.' },
          {
            text: 'Schalte im selben Projekt beide Schnittstellen ein („Aktivieren“). Oben auf der Seite steht, welches Projekt gewählt ist.',
            wege: [
              { name: 'Google Calendar API öffnen', ziel: `${CLOUD}/apis/library/calendar-json.googleapis.com` },
              { name: 'CalDAV API öffnen', ziel: `${CLOUD}/apis/library/caldav.googleapis.com` },
            ],
          },
          { text: 'Trage Client-ID und Clientschlüssel hier ein. Du kannst auch den ganzen Inhalt der JSON-Datei ins erste Feld einfügen.' },
        ]}
      />
      <KontoFeld label="Client-ID" value={id} onChangeText={(w) => uebernehmen(w, setId)} placeholder="….apps.googleusercontent.com" autoComplete="off" />
      <KontoFeld label="Clientschlüssel" value={geheim} onChangeText={(w) => uebernehmen(w, setGeheim)} secureTextEntry autoComplete="off" onSubmitEditing={() => bereit && void los({ id, geheim })} />
      {fehler && <Type variant="caption" tone="danger" accessibilityRole="alert">{fehler}</Type>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
        <GlassButton size="sm" accessibilityLabel="Weiter zu Google" disabled={!bereit} onPress={() => void los({ id, geheim })}>
          <Type variant="label" tone="auf">{laeuft ? 'Google wird geöffnet …' : 'Weiter zu Google'}</Type>
        </GlassButton>
        <GlassButton size="sm" variant="secondary" accessibilityLabel="Doch nicht anmelden" onPress={onAbbrechen}>
          <Type variant="label" tone="teal">Abbrechen</Type>
        </GlassButton>
      </View>
      <Type variant="caption" tone="text3" style={{ lineHeight: T.xs * 1.5 }}>
        Beides liegt auf Stoas Server und kommt nie in den Browser zurück. Was Stoa darf, kannst du bei Google jederzeit zurückziehen.
      </Type>
    </View>
  );
}

/** Erst einrichten, dann genügt ein Knopf. */
function Anmelden({ knopf }: { knopf: string }) {
  const { data, isError, refetch } = useQuery({ queryKey: ['googleZugang'], queryFn: zugangsstand, retry: false, networkMode: 'always', staleTime: 0 });
  const [offen, setOffen] = useState(false);
  const { fehler, laeuft, los } = useAnmelden();
  const oben = useRef<View>(null);
  const druecken = () => {
    if (data?.bereit) return void los(null);
    if (!data) return void refetch();
    setOffen(true);
  };
  return (
    <>
      <View ref={oben} />
      <Klapp offen={!offen}>
        <View style={{ marginTop: Spacing.md, gap: Spacing.sm, alignItems: 'flex-start' }}>
          <GlassButton size="sm" variant="secondary" accessibilityLabel={knopf} disabled={laeuft} onPress={druecken}>
            <Type variant="label" tone="teal">{laeuft ? 'Google wird geöffnet …' : knopf}</Type>
          </GlassButton>
          {(fehler || isError) && <Type variant="caption" tone="danger" accessibilityRole="alert">{fehler ?? 'Der Server ist gerade nicht erreichbar. Tippe noch einmal.'}</Type>}
          {data?.bereit && (
            <PressableScale accessibilityLabel="Andere Client-ID eintragen" onPress={() => setOffen(true)} style={{ paddingVertical: Spacing.xs }}>
              <Type variant="caption" tone="text3">Andere Client-ID eintragen</Type>
            </PressableScale>
          )}
        </View>
      </Klapp>
      <Klapp offen={offen}>
        <Einrichtung
          rueckweg={data?.rueckweg ?? ''}
          onAbbrechen={() => {
            setOffen(false);
            insBild(oben);
          }}
        />
      </Klapp>
    </>
  );
}

export function GoogleKontoTeil() {
  const stand = useGoogleKonto();
  if (stand.benutzer === null) {
    return (
      <>
        <Type variant="caption" tone="text2" style={{ marginTop: 2, lineHeight: T.xs * 1.5 }}>
          Mit einer Anmeldung bei Google stehen deine Termine (am iPhone unter „Gmail“) überall in Stoa, und du kannst sie hier anlegen, ändern und löschen.
        </Type>
        <Anmelden knopf="Bei Google anmelden" />
      </>
    );
  }
  return (
    <VerbundeneKalender
      stand={{ ...stand, benutzer: stand.benutzer }}
      abgleich={googleKontoAbgleich}
      was="Google-Kalender"
      dort="Google"
      abgewiesen="Google nimmt die Anmeldung nicht mehr an."
      onAbgleichen={() => void googleKonto.takt(true)}
      onTrennen={googleKonto.trennen}
      getrennt="Google ist getrennt. Dort bleibt alles, wie es ist."
      erneuern={
        <>
          <Type variant="caption" tone="text2" style={{ marginTop: Spacing.xs, lineHeight: T.xs * 1.5 }}>
            Das geschieht, wenn du sie bei Google zurückziehst oder Stoa ein halbes Jahr nicht öffnest. Danach geht es weiter, wo es aufgehört hat.
          </Type>
          <Anmelden knopf="Neu anmelden" />
        </>
      }
      hinweis="Hier steht jeder Kalender, der auch bei Google in deiner Liste ist. Geteilte kannst du ändern, wenn es dir dort erlaubt wurde."
    />
  );
}
