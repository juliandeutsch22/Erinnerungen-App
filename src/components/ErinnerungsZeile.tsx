// ErinnerungsZeile.tsx — wann ein Termin sich meldet: eine Zeile mit dem, was gilt,
// aufgeklappt die Auswahl. Steht im Termin-Editor und, als Vorgabe, in den
// Einstellungen.
import { Bell } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { PressableScale } from '@/components/PressableScale';
import { Expanded } from '@/components/SheetParts';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { requestReschedule } from '@/lib/notifications';
import { pushEinrichten } from '@/lib/push';
import { auswahlMit, type Vorlauf, vorlaufText } from '@/lib/terminErinnerung';
import { mitteilungenErlauben, mitteilungsStand } from '@/lib/webMitteilungen';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function ErinnerungsWahl({ wert, ganztags, onWahl }: { wert: Vorlauf; ganztags: boolean; onWahl: (v: Vorlauf) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
      {auswahlMit(wert, ganztags).map((v) => (
        <Chip key={String(v)} label={vorlaufText(v)} active={v === wert} accessibilityLabel={`Erinnerung: ${vorlaufText(v)}`} onPress={() => onWahl(v)} />
      ))}
    </View>
  );
}

/** Ohne Erlaubnis bliebe die schönste Wahl stumm — und niemand wüsste, warum. */
export function MitteilungsHinweis() {
  const [stand, setStand] = useState(() => (Platform.OS === 'web' ? mitteilungsStand() : 'erlaubt'));
  if (stand === 'erlaubt') return null;
  if (stand !== 'offen') {
    return (
      <Type variant="caption" tone="text3">
        {stand === 'fehlt'
          ? 'Dieser Browser zeigt keine Mitteilungen. Am iPhone geht es, sobald Stoa auf dem Home-Bildschirm liegt.'
          : 'Auf diesem Gerät sind Mitteilungen für Stoa gesperrt.'}
      </Type>
    );
  }
  return (
    <PressableScale
      accessibilityLabel="Mitteilungen auf diesem Gerät erlauben"
      onPress={() =>
        void mitteilungenErlauben().then(async (s) => {
          await pushEinrichten();
          setStand(s);
          requestReschedule();
        })
      }
      style={{ alignSelf: 'flex-start', paddingVertical: Spacing.xs }}
    >
      <Type variant="label" tone="teal">Mitteilungen auf diesem Gerät erlauben</Type>
    </PressableScale>
  );
}

export function ErinnerungsZeile({
  label = 'Erinnerung',
  wert,
  ganztags,
  onWahl,
  offen,
  onOeffnen,
  hinweis,
  schlicht = false,
  statt,
}: {
  label?: string;
  wert: Vorlauf;
  ganztags: boolean;
  onWahl: (v: Vorlauf) => void;
  offen: boolean;
  onOeffnen: () => void;
  hinweis?: string | null;
  /** Auf einer Seite statt in der Gruppe eines Fensters: ohne Symbol und Einzug. */
  schlicht?: boolean;
  /** Steht statt „Keine“ da. */
  statt?: string;
}) {
  const colors = useColors();
  const text = wert === null ? (statt ?? vorlaufText(null)) : vorlaufText(wert);
  const auswahl = (
    <View style={{ gap: Spacing.sm }}>
      <ErinnerungsWahl wert={wert} ganztags={ganztags} onWahl={onWahl} />
      {!!hinweis && <Type variant="caption" tone="text3">{hinweis}</Type>}
      {!schlicht && wert !== null && <MitteilungsHinweis />}
    </View>
  );
  return (
    <>
      <PressableScale
        accessibilityLabel={`${label}: ${text}`}
        accessibilityState={{ expanded: offen }}
        onPress={onOeffnen}
        pressedScale={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: schlicht ? 0 : Spacing.md }}
      >
        {!schlicht && <Bell size={18} color={wert === null ? colors.text3 : colors.teal} strokeWidth={2} />}
        <Type variant="body" style={{ flex: 1 }}>{label}</Type>
        <Type variant="label" tone={wert === null ? 'text2' : 'teal'} numberOfLines={1} style={{ maxWidth: 190 }}>{text}</Type>
        <DisclosureChevron open={offen} color={colors.text3} />
      </PressableScale>
      <Klapp offen={offen}>{schlicht ? <View style={{ paddingBottom: Spacing.sm }}>{auswahl}</View> : <Expanded>{auswahl}</Expanded>}</Klapp>
    </>
  );
}
