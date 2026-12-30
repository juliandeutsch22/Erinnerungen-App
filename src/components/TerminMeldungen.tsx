// TerminMeldungen.tsx — Einstellungen: wann sich Termine melden, solange am Termin
// selbst nichts anderes gewählt ist.
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { DisclosureChevron } from '@/components/DisclosureChevron';
import { ErinnerungsZeile } from '@/components/ErinnerungsZeile';
import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { useDeviceCalendars } from '@/data/calendarQueries';
import { usePeople } from '@/data/personQueries';
import { hasCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { GEBURTSTAGE } from '@/lib/geburtstage';
import { hapticSelect } from '@/lib/haptics';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing } from '@/theme/theme.tokens';

type Fach = 'zeit' | 'ganztags' | 'kalender';

export function TerminMeldungen() {
  const colors = useColors();
  const ton = useListenTon();
  const { terminVorgabe, terminVorgabeGanztags, terminStill } = useSettings();
  const [offen, setOffen] = useState<Fach | null>(null);
  const [zugriff, setZugriff] = useState(kalenderOhneFrage);
  useEffect(() => {
    void hasCalendarPermission().then(setZugriff);
  }, []);
  const { data: kalender } = useDeviceCalendars(zugriff);
  const { data: personen } = usePeople();
  const mitGeburtstag = (personen ?? []).some((p) => !!p.geburtstag);
  const alle = [...(kalender ?? []), ...(mitGeburtstag ? [{ id: GEBURTSTAGE, title: 'Geburtstage deiner Personen', color: null }] : [])];
  const laut = alle.filter((k) => !terminStill.includes(k.id));

  const klapp = (f: Fach) => () => {
    hapticSelect();
    setOffen((da) => (da === f ? null : f));
  };

  return (
    <View style={{ marginTop: Spacing.xs }}>
      <ErinnerungsZeile label="Mit Uhrzeit" wert={terminVorgabe} ganztags={false} schlicht offen={offen === 'zeit'} onOeffnen={klapp('zeit')} onWahl={(v) => useSettings.setState({ terminVorgabe: v })} />
      <ErinnerungsZeile label="Ganztägig" wert={terminVorgabeGanztags} ganztags schlicht offen={offen === 'ganztags'} onOeffnen={klapp('ganztags')} onWahl={(v) => useSettings.setState({ terminVorgabeGanztags: v })} />
      {(alle.length > 1 || mitGeburtstag) && (
        <>
          <PressableScale
            accessibilityLabel="Welche Kalender sich melden"
            accessibilityState={{ expanded: offen === 'kalender' }}
            onPress={klapp('kalender')}
            pressedScale={0.99}
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md }}
          >
            <Type variant="body" style={{ flex: 1 }}>Kalender</Type>
            <Type variant="label" tone={laut.length > 0 ? 'teal' : 'text2'} tabular>{laut.length === alle.length ? 'Alle' : laut.length === 0 ? 'Keiner' : `${laut.length} von ${alle.length}`}</Type>
            <DisclosureChevron open={offen === 'kalender'} color={colors.text3} />
          </PressableScale>
          <Klapp offen={offen === 'kalender'}>
            <View>
              {alle.map((k) => {
                const an = !terminStill.includes(k.id);
                return (
                  <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 44 }}>
                    <View style={{ width: 10, height: 10, borderRadius: R.pill, backgroundColor: k.color === null ? colors.teal : ton(k.color) }} />
                    <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{k.title}</Type>
                    <Schalter
                      an={an}
                      accessibilityLabel={k.id === GEBURTSTAGE ? 'An Geburtstage erinnern' : `An Termine aus „${k.title}“ erinnern`}
                      onWechsel={() => useSettings.setState((s) => ({ terminStill: an ? [...s.terminStill, k.id] : s.terminStill.filter((x) => x !== k.id) }))}
                    />
                  </View>
                );
              })}
            </View>
          </Klapp>
        </>
      )}
    </View>
  );
}
