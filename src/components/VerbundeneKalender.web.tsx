// VerbundeneKalender.web.tsx — was die Karten für iPhone- und Google-Kalender
// gemeinsam haben, sobald verbunden ist: Stand, Kalender mit Schaltern, Trennen.
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Seam } from '@/components/Seam';
import { Type } from '@/components/Type';
import type { DavAbgleich } from '@/data/web/davAbgleich';
import type { DavStand } from '@/data/web/davTyp';
import { kalenderZeigen } from '@/data/web/fremde.web';
import { melde } from '@/lib/undo';
import { useNow } from '@/lib/useToday';
import { useSettings } from '@/theme/settings.store';
import { useListenTon } from '@/theme/useListenTon';
import { Spacing, T } from '@/theme/theme.tokens';

export function vorWieLange(zuletzt: number, jetzt: number): string {
  const min = Math.floor((jetzt - zuletzt) / 60_000);
  return min < 1 ? 'gerade eben' : min === 1 ? 'vor einer Minute' : min < 120 ? `vor ${min} Minuten` : `vor ${Math.round(min / 60)} Stunden`;
}

export function standSatz(s: DavStand, jetzt: number, dort: string, abgewiesen: string): string {
  const offen = s.offen > 0 ? ` ${s.offen === 1 ? 'Eine Änderung wartet' : `${s.offen} Änderungen warten`} hier und ${s.offen === 1 ? 'geht' : 'gehen'} von selbst hinüber.` : '';
  if (s.problem === 'kennwort') return `${abgewiesen}${offen}`;
  if (s.fortschritt && s.fortschritt.von > 0) return `Termine werden geholt — ${s.fortschritt.da} von ${s.fortschritt.von}.`;
  if (s.problem === 'netz') return `${dort} ist gerade nicht erreichbar.${offen}`;
  if (s.zuletzt === 0) return 'Termine werden geholt …';
  if (s.offen > 0) return 'Wird übertragen …';
  return `Abgeglichen ${vorWieLange(s.zuletzt, jetzt)}.`;
}

/** Eine Zeile je Kalender: ohne sie sähe ein leerer Kalender aus wie ein kaputter. */
export function kalenderSatz(zahl: { da: number; unlesbar: number } | undefined, luecke: string | undefined, dort: string): string {
  const da = zahl?.da ?? 0;
  const menge = da === 0 ? `Bei ${dort} ist er leer` : da === 1 ? '1 Termin' : `${da.toLocaleString('de-AT')} Termine`;
  if (luecke) return da === 0 ? `Ließ sich nicht holen (${luecke})` : `${menge}, nicht alles ließ sich holen (${luecke})`;
  return zahl?.unlesbar ? `${menge}, ${zahl.unlesbar} davon unlesbar` : menge;
}

export function VerbundeneKalender({ stand, abgleich, was, dort, abgewiesen, erneuern, hinweis, getrennt, onAbgleichen, onTrennen }: {
  stand: DavStand & { benutzer: string };
  abgleich: DavAbgleich;
  /** „iPhone-Kalender“ */
  was: string;
  /** „iCloud“ */
  dort: string;
  abgewiesen: string;
  /** Steht da, solange der Anbieter die Anmeldung nicht mehr annimmt. */
  erneuern: React.ReactNode;
  hinweis: string;
  getrennt: string;
  onAbgleichen: () => void;
  onTrennen: () => Promise<boolean>;
}) {
  const jetzt = useNow();
  const ton = useListenTon();
  const aus = useSettings((s) => s.icloudAus);
  const { data: zahlen } = useQuery({ queryKey: ['deviceEvents', 'zahlen', was], queryFn: abgleich.zahlen });
  const [sicher, setSicher] = useState(false);
  const [laeuft, setLaeuft] = useState(false);

  const trennen = async () => {
    if (!sicher) return setSicher(true);
    setLaeuft(true);
    const ok = await onTrennen();
    setLaeuft(false);
    setSicher(false);
    melde(ok ? getrennt : 'Der Server ist gerade nicht erreichbar. Der Kalender ist noch verbunden.');
  };

  return (
    <>
      <Type variant="caption" tone="text2" style={{ marginTop: 2 }}>{stand.benutzer}</Type>
      <PressableScale accessibilityLabel={`${was} jetzt abgleichen`} onPress={onAbgleichen} style={{ marginTop: Spacing.sm }}>
        <Type variant="caption" tone={stand.problem === 'kennwort' ? 'warning' : 'teal'}>{standSatz(stand, jetzt.getTime(), dort, abgewiesen)}</Type>
      </PressableScale>
      {stand.problem === 'kennwort' && erneuern}

      <Seam />

      <Type variant="label">Anzeigen</Type>
      {stand.kalender.map((k) => (
        <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: ton(k.farbe ?? '#7E8C5C') }} />
          <View style={{ flex: 1, paddingVertical: Spacing.xs }}>
            <Type variant="body" numberOfLines={1}>{k.name}</Type>
            {zahlen && stand.zuletzt > 0 && (
              <Type variant="caption" tone={stand.luecken[k.id] ? 'warning' : 'text3'}>
                {kalenderSatz(zahlen[k.id], stand.luecken[k.id], dort)}{k.schreibbar ? '' : ' · nur lesen'}
              </Type>
            )}
          </View>
          <Schalter an={!aus.includes(k.id)} accessibilityLabel={`Kalender ${k.name} anzeigen`} onWechsel={() => kalenderZeigen(k.id, aus.includes(k.id))} />
        </View>
      ))}

      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm, lineHeight: T.xs * 1.5 }}>{hinweis}</Type>

      <Seam />

      <PressableScale accessibilityLabel={sicher ? 'Wirklich trennen' : `${was} trennen`} disabled={laeuft} onPress={() => void trennen()} style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}>
        <Type variant="label" tone={sicher ? 'danger' : 'text3'}>{sicher ? 'Wirklich trennen? Tippe erneut.' : 'Trennen'}</Type>
      </PressableScale>
    </>
  );
}
