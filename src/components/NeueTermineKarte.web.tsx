// NeueTermineKarte.web.tsx — in welchen Kalender Neues kommt, sobald iPhone oder
// Google verbunden ist, und der Weg für Termine, die noch nur in Stoa liegen.
import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { Reveal } from '@/components/Reveal';
import { Type } from '@/components/Type';
import { nurInStoa } from '@/data/web/davAbgleich';
import { alleHinueber, neuesNach, zielVon } from '@/data/web/fremde.web';
import { useGoogleKonto } from '@/data/web/googleKontoTyp';
import { useIcloud } from '@/data/web/icloudTyp';
import { rememberUndo } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';
import { Spacing, T } from '@/theme/theme.tokens';

export function NeueTermineKarte() {
  const iphone = useIcloud((s) => s.kalender);
  const google = useGoogleKonto((s) => s.kalender);
  const aus = useSettings((s) => s.icloudAus);
  const gewaehlt = useSettings((s) => s.neueTermineIn);
  const { data: eigene = [] } = useQuery({ queryKey: ['deviceEvents', 'nurInStoa'], queryFn: nurInStoa });
  const [laeuft, setLaeuft] = useState(false);

  const alle = [...iphone, ...google];
  const waehlbar = alle.filter((k) => k.schreibbar && !aus.includes(k.id));
  if (alle.length === 0) return null;
  const ziel = zielVon(alle, gewaehlt, aus);
  const name = waehlbar.find((k) => k.id === ziel)?.name;

  const hinueber = async () => {
    setLaeuft(true);
    const { zahl, zurueck } = await alleHinueber();
    setLaeuft(false);
    if (zahl > 0) rememberUndo(zahl === 1 ? `Ein Termin kommt in „${name}“` : `${zahl} Termine kommen in „${name}“`, zurueck);
  };

  return (
    <Reveal delay={78}>
      <GlassPanel>
        <Type variant="heading" style={{ fontSize: T.lg + 2, lineHeight: (T.lg + 2) * 1.25 }}>Neue Termine kommen in</Type>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm }}>
          {waehlbar.map((k) => (
            <Chip key={k.id} label={k.name} active={ziel === k.id} onPress={() => neuesNach(k.id)} />
          ))}
          <Chip label="Stoa" active={ziel === null} accessibilityLabel="Stoa, nicht im iPhone" onPress={() => neuesNach('stoa')} />
        </View>
        <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm, lineHeight: T.xs * 1.5 }}>
          Beim Anlegen kannst du jedes Mal einen anderen wählen. Was im Stoa-Kalender liegt, siehst du nur hier in der Web-App.
        </Type>
        {eigene.length > 0 && name && (
          <GlassButton size="sm" variant="secondary" disabled={laeuft} accessibilityLabel="Termine aus Stoa übernehmen" onPress={() => void hinueber()} style={{ marginTop: Spacing.md, alignSelf: 'flex-start' }}>
            <Type variant="label" tone="teal">{eigene.length === 1 ? `Einen Termin aus Stoa in „${name}“ übernehmen` : `${eigene.length} Termine aus Stoa in „${name}“ übernehmen`}</Type>
          </GlassButton>
        )}
      </GlassPanel>
    </Reveal>
  );
}
