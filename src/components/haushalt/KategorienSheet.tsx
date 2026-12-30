// KategorienSheet.tsx — Kategorien und Monatsbudgets. Ein Budget ist freiwillig;
// ohne steht nirgends eine Grenze.
import { Plus, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { InsetField } from '@/components/InsetField';
import { KeyboardDoneBar, keyboardDoneProps } from '@/components/KeyboardDone';
import { PressableScale } from '@/components/PressableScale';
import { Segment } from '@/components/Segment';
import { AktionsZeile, Expanded, Group, RowDivider } from '@/components/SheetParts';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp, Zeile } from '@/components/Zeile';
import { newId } from '@/data/types';
import { hapticSelect } from '@/lib/haptics';
import { betragFeld, euro, type Kategorie, leseBetrag, SONSTIGES } from '@/lib/haushalt';
import { rememberUndo } from '@/lib/undo';
import { webNoOutline } from '@/theme/layout';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

import { KategorieZeichen } from './BuchungZeile';
import { KATEGORIE_ICONS } from './icons';

const setze = (haushaltKategorien: Kategorie[]): void => void useSettings.setState({ haushaltKategorien });
const alle = () => useSettings.getState().haushaltKategorien;
const aendere = (id: string, patch: Partial<Kategorie>) => setze(alle().map((k) => (k.id === id ? { ...k, ...patch } : k)));

export function KategorienSheet({ onClose }: { onClose: () => void }) {
  const kategorien = useSettings((s) => s.haushaltKategorien);
  const [art, setArt] = useState<Kategorie['art']>('aus');
  const [offen, setOffen] = useState<string | null>(null);

  const neu = () => {
    const id = newId();
    // Vor „Sonstiges“, das bleibt am Ende.
    const vor = alle().findIndex((k) => k.id === SONSTIGES[art]);
    const liste = [...alle()];
    liste.splice(vor < 0 ? liste.length : vor, 0, { id, name: 'Neue Kategorie', icon: 'punkte', art, budget: null });
    setze(liste);
    setOffen(id);
  };
  const loesche = (k: Kategorie) => {
    const vorher = alle();
    setze(vorher.filter((x) => x.id !== k.id));
    rememberUndo(`„${k.name}“ gelöscht`, () => setze(vorher));
  };

  return (
    <BottomSheet visible title="Kategorien" onClose={onClose}>
      <View style={{ gap: Spacing.md }}>
        <Segment
          werte={[
            { value: 'aus', label: 'Ausgaben' },
            { value: 'ein', label: 'Einnahmen' },
          ]}
          wert={art}
          onWahl={(a) => {
            setOffen(null);
            setArt(a);
          }}
        />
        {art === 'aus' && (
          <Type variant="caption" tone="text3">Mit einem Budget je Monat siehst du im Haushaltsbuch, wie viel davon noch übrig ist.</Type>
        )}
        <Group key={art}>
          {kategorien
            .filter((k) => k.art === art)
            .map((k, i) => (
              <Zeile key={k.id}>
                {i > 0 && <RowDivider />}
                <Eine
                  k={k}
                  offen={offen === k.id}
                  onKlapp={() => {
                    hapticSelect();
                    setOffen((o) => (o === k.id ? null : k.id));
                  }}
                  onLoeschen={() => loesche(k)}
                />
              </Zeile>
            ))}
          <RowDivider />
          <AktionsZeile Icon={Plus} label="Neue Kategorie" onPress={neu} />
        </Group>
      </View>
      <KeyboardDoneBar />
    </BottomSheet>
  );
}

function Eine({ k, offen, onKlapp, onLoeschen }: { k: Kategorie; offen: boolean; onKlapp: () => void; onLoeschen: () => void }) {
  const colors = useColors();
  const [name, setName] = useState(k.name);
  const [budget, setBudget] = useState(k.budget ? betragFeld(k.budget) : '');
  const fest = k.id === SONSTIGES.aus || k.id === SONSTIGES.ein;
  const unlesbar = budget.trim() !== '' && leseBetrag(budget) === null;
  const feld = [{ fontSize: T.md, color: colors.text, paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md }, webNoOutline];

  return (
    <View>
      <PressableScale
        accessibilityLabel={`${k.name}${k.budget ? `, Budget ${euro(k.budget, true)}` : ''}, bearbeiten`}
        accessibilityState={{ expanded: offen }}
        onPress={onKlapp}
        pressedScale={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md }}
      >
        <KategorieZeichen icon={k.icon} color={colors.teal} />
        <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{k.name}</Type>
        {k.budget !== null && <Type variant="caption" tone="text3" tabular>{euro(k.budget, true)}</Type>}
        <DisclosureChevron open={offen} color={colors.text3} />
      </PressableScale>
      <Klapp offen={offen}><Expanded>
        <View style={{ gap: Spacing.sm }}>
          <InsetField>
            <TextInput
              value={name}
              onChangeText={(t) => {
                setName(t);
                if (t.trim()) aendere(k.id, { name: t.trim() });
              }}
              // Leer gelassen gilt der alte Name weiter — und steht dann auch da.
              onBlur={() => setName((n) => n.trim() || k.name)}
              selectTextOnFocus={k.name === 'Neue Kategorie'}
              placeholder="Name"
              placeholderTextColor={colors.text3}
              accessibilityLabel="Name der Kategorie"
              style={feld}
            />
          </InsetField>
          {k.art === 'aus' && (
            <InsetField>
              <TextInput
                value={budget}
                onChangeText={(t) => {
                  const s = t.replace(/[^\d.,]/g, '');
                  setBudget(s);
                  if (s.trim() === '' || leseBetrag(s) !== null) aendere(k.id, { budget: leseBetrag(s) });
                }}
                placeholder="Budget je Monat in Euro (freiwillig)"
                placeholderTextColor={colors.text3}
                keyboardType="decimal-pad"
                accessibilityLabel="Budget je Monat"
                {...keyboardDoneProps}
                style={feld}
              />
            </InsetField>
          )}
          {unlesbar && <Type variant="caption" tone="warning">Das ist kein Betrag. So geht es: 400</Type>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs }}>
            {Object.keys(KATEGORIE_ICONS).map((icon) => (
              <PressableScale
                key={icon}
                accessibilityLabel={`Symbol ${icon}`}
                accessibilityState={{ selected: icon === k.icon }}
                onPress={() => {
                  hapticSelect();
                  aendere(k.id, { icon });
                }}
                style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: R.md, borderWidth: 1, borderColor: icon === k.icon ? colors.teal : colors.border, backgroundColor: icon === k.icon ? colors.auswahl : undefined }}
              >
                <KategorieZeichen icon={icon} color={icon === k.icon ? colors.teal : colors.text3} />
              </PressableScale>
            ))}
          </View>
          {!fest && (
            <PressableScale accessibilityLabel={`Kategorie ${k.name} löschen`} onPress={onLoeschen} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm, alignSelf: 'flex-start' }}>
              <Trash2 size={16} color={colors.danger} strokeWidth={2} />
              <Type variant="label" tone="danger">Löschen — Einträge zählen dann zu „Sonstiges“</Type>
            </PressableScale>
          )}
        </View>
      </Expanded></Klapp>
    </View>
  );
}
