// ActionEditSheet.tsx — einen einzelnen Vorschlag des Assistenten schnell
// zurechtrücken, bevor er übernommen wird.
//
// Vorher gab es nur ganz oder gar nicht: abwählen oder hinnehmen. Wenn der
// Titel fast stimmt oder das Datum einen Tag daneben liegt, ist beides falsch —
// man will es in zehn Sekunden geradeziehen, nicht abwählen und von Hand neu
// anlegen.
//
// Bewusst KEIN vollständiger Aufgaben-Editor: Titel, Datum, Uhrzeit, Liste.
// Alles Weitere (Tags, Wiederholung, Schritte) macht man danach in der echten
// Aufgabe — hier zählt Tempo.
import { CalendarDays, Clock } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { keyboardDoneProps } from '@/components/KeyboardDone';
import { MiniCalendar } from '@/components/MiniCalendar';
import { SchalterBild } from '@/components/Schalter';
import { PressableScale } from '@/components/PressableScale';
import { TimeField } from '@/components/TimeField';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Klapp } from '@/components/Zeile';
import { useFolders } from '@/data/folderQueries';
import type { List } from '@/data/types';
import type { AssistantAction } from '@/lib/assistant';
import { terminTitel } from '@/lib/aenderungen';
import { formatDueDate, todayStr } from '@/lib/dates';
import { hapticSelect } from '@/lib/haptics';
import { betragFeld, leseBetrag } from '@/lib/haushalt';
import { findeOrdner, moeglicheOrte, ordnerPfad } from '@/lib/ordnerLogic';
import { useSettings } from '@/theme/settings.store';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

/** Welcher Vorschlag wird gerade bearbeitet? Der Index zeigt zurück in den Block. */
export type EditTarget =
  | { kind: 'aufgabe'; index: number }
  | { kind: 'termin'; index: number }
  | { kind: 'notiz'; index: number }
  | { kind: 'buchung'; index: number };

/** Zeilenschlüssel („a0“, „n2“) → was bearbeitet wird. */
export const editZiel = (key: string): EditTarget => ({
  kind: key.startsWith('a') ? 'aufgabe' : key.startsWith('t') ? 'termin' : key.startsWith('b') ? 'buchung' : 'notiz',
  index: Number(key.slice(1)),
});

export function ActionEditSheet({
  target,
  actions,
  lists,
  onClose,
  onSave,
}: {
  target: EditTarget;
  actions: AssistantAction;
  lists: List[];
  onClose: () => void;
  /** Gibt den geänderten Block zurück — der Aufrufer ersetzt damit seinen Stand. */
  onSave: (next: AssistantAction) => void;
}) {
  const colors = useColors();
  const aufgabe = target.kind === 'aufgabe' ? actions.aufgaben[target.index] : null;
  const termin = target.kind === 'termin' ? actions.termine[target.index] : null;
  const notiz = target.kind === 'notiz' ? actions.notizen[target.index] : null;

  const buchung = target.kind === 'buchung' ? actions.buchungen[target.index] : null;
  const kategorien = useSettings((s) => s.haushaltKategorien);

  const [titel, setTitel] = useState(aufgabe?.titel ?? termin?.titel ?? buchung?.titel ?? notiz?.text ?? '');
  const [datum, setDatum] = useState<string | null>(aufgabe?.datum ?? termin?.datum ?? (buchung ? (buchung.datum ?? todayStr()) : null));
  const [betrag, setBetrag] = useState(buchung ? betragFeld(Math.round(buchung.betrag * 100)) : '');
  const [kategorie, setKategorie] = useState(buchung?.kategorie);
  const cent = leseBetrag(betrag);
  const unvollstaendig = titel.trim().length === 0 || (buchung !== null && cent === null);
  const [zeit, setZeit] = useState<string | null>(aufgabe?.zeit ?? termin?.start ?? null);
  const [liste, setListe] = useState<string | undefined>(aufgabe?.liste);
  // Hängt sie an einem Termin, lässt sich das hier lösen.
  const zumTermin = terminTitel(aufgabe ?? notiz ?? {}, actions.termine);
  const [amTermin, setAmTermin] = useState(true);
  const { data: ordner = [] } = useFolders();
  const [ablage, setAblage] = useState<string | undefined>(() => {
    const da = notiz?.ordner ? findeOrdner(notiz.ordner, ordner) : null;
    return da ? ordnerPfad(ordner, da.id) : notiz?.ordner;
  });
  // Auch einer, der erst mit diesem Vorschlag entsteht, steht zur Wahl.
  const ablagen = [...new Set([...moeglicheOrte(ordner, null).map((x) => ordnerPfad(ordner, x.ordner.id)), ...actions.ordner.filter((o) => !o.tags).map((o) => o.name), ...(ablage ? [ablage] : [])])];
  // Nur Termine haben einen Ort — Aufgaben und Notizen kennen ihn nicht.
  const [ort, setOrt] = useState(termin?.ort ?? '');
  const [zeigeDatum, setZeigeDatum] = useState(false);

  const feld = {
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: colors.chipBorder,
    backgroundColor: colors.chip,
    padding: Spacing.sm,
    fontSize: T.md,
    color: colors.text,
  } as const;

  const speichern = () => {
    const text = titel.trim();
    if (unvollstaendig) return;
    if (target.kind === 'aufgabe') {
      const next = [...actions.aufgaben];
      next[target.index] = { ...next[target.index], titel: text, datum: datum ?? undefined, zeit: zeit ?? undefined, liste };
      if (!amTermin) Object.assign(next[target.index], { termin: undefined, terminBezug: undefined, terminNeu: undefined });
      onSave({ ...actions, aufgaben: next });
    } else if (target.kind === 'termin') {
      const next = [...actions.termine];
      // Ein Termin OHNE Datum ergibt keinen Kalendereintrag — dann bleibt das alte stehen.
      const neuesDatum = datum ?? next[target.index].datum;
      const altesEnde = next[target.index].enddatum;
      next[target.index] = {
        ...next[target.index],
        titel: text,
        datum: neuesDatum,
        // Schiebt man den Beginn hinter das Ende, ist die Spanne hinfällig —
        // sonst stünde ein Termin da, der vor seinem Anfang endet.
        enddatum: altesEnde && altesEnde > neuesDatum ? altesEnde : undefined,
        start: zeit ?? undefined,
        // Leer geräumt heißt: doch kein Ort. `undefined` und nicht '' — so
        // sieht der Kalender-Weg gar keinen Ort, statt einen leeren.
        ort: ort.trim() ? ort.trim() : undefined,
      };
      onSave({ ...actions, termine: next });
    } else if (target.kind === 'buchung') {
      const next = [...actions.buchungen];
      next[target.index] = { ...next[target.index], titel: text, betrag: cent! / 100, datum: datum ?? undefined, kategorie };
      onSave({ ...actions, buchungen: next });
    } else {
      const next = [...actions.notizen];
      next[target.index] = { ...next[target.index], text, ordner: ablage };
      if (!amTermin) Object.assign(next[target.index], { termin: undefined, terminBezug: undefined, terminNeu: undefined });
      onSave({ ...actions, notizen: next });
    }
    onClose();
  };

  const titelLabel = target.kind === 'notiz' ? 'Notiz' : 'Titel';

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Vorschlag ändern"
      footer={
        <GlassButton accessibilityLabel="Vorschlag sichern" onPress={speichern} disabled={unvollstaendig}>
          <Type variant="label" tone="auf">Übernehmen</Type>
        </GlassButton>
      }
    >
      <View style={{ gap: Spacing.md }}>
        <View style={{ gap: Spacing.xs }}>
          <Type variant="label" tone="text2">{titelLabel}</Type>
          <TextInput
            value={titel}
            onChangeText={setTitel}
            multiline={target.kind === 'notiz'}
            accessibilityLabel={`${titelLabel} des Vorschlags`}
            placeholderTextColor={colors.text3}
            {...(target.kind === 'notiz' ? keyboardDoneProps : {})}
            style={[feld, target.kind === 'notiz' ? { minHeight: 96, textAlignVertical: 'top' } : null, webNoOutline]}
          />
        </View>

        {buchung && (
          <View style={{ gap: Spacing.xs }}>
            <Type variant="label" tone="text2">Betrag</Type>
            <TextInput
              value={betrag}
              onChangeText={setBetrag}
              inputMode="decimal"
              placeholder="0,00"
              placeholderTextColor={colors.text3}
              accessibilityLabel="Betrag in Euro"
              style={[feld, webNoOutline]}
            />
          </View>
        )}

        {target.kind !== 'notiz' && (
          <>
            <View style={{ gap: Spacing.xs }}>
              <PressableScale
                accessibilityLabel={zeigeDatum ? 'Datum zuklappen' : 'Datum ändern'}
                onPress={() => {
                  hapticSelect();
                  setZeigeDatum((v) => !v);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Type variant="label" tone="text2">Datum</Type>
                <Type variant="label" tone={datum ? 'teal' : 'text3'} tabular>
                  {datum ? formatDueDate(datum, todayStr()) : 'Keins'}
                </Type>
              </PressableScale>
              <Klapp offen={zeigeDatum}>
                <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, padding: Spacing.sm }}>
                  <MiniCalendar selected={datum} onSelect={setDatum} />
                </View>
              </Klapp>
            </View>

            {!buchung && <View style={{ gap: Spacing.xs }}>
              <PressableScale
                accessibilityRole="switch"
                accessibilityState={{ checked: zeit !== null }}
                accessibilityLabel={zeit !== null ? 'Uhrzeit entfernen' : 'Uhrzeit hinzufügen'}
                onPress={() => {
                  hapticSelect();
                  setZeit((v) => (v === null ? '09:00' : null));
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}
              >
                <Clock size={18} color={zeit !== null ? colors.teal : colors.text3} strokeWidth={2} />
                <Type variant="body" style={{ flex: 1 }}>Uhrzeit</Type>
                <SchalterBild an={zeit !== null} />
              </PressableScale>
              <Klapp offen={zeit !== null}><TimeField value={zeit ?? '09:00'} onChange={setZeit} accessibilityLabel="Uhrzeit wählen" /></Klapp>
            </View>}
          </>
        )}

        {/* Der Ort — nur beim Termin. Der Assistent trägt ihn nur ein, wenn er
            im Gesagten stand; hier kann man ihn nachtragen oder korrigieren,
            bevor irgendetwas im Kalender landet. */}
        {target.kind === 'termin' && (
          <View style={{ gap: Spacing.xs }}>
            <Type variant="label" tone="text2">Ort</Type>
            <TextInput
              value={ort}
              onChangeText={setOrt}
              placeholder="Wo? (optional)"
              placeholderTextColor={colors.text3}
              accessibilityLabel="Ort des Termins"
              style={[feld, webNoOutline]}
            />
          </View>
        )}

        {zumTermin && (
          <PressableScale
            accessibilityRole="switch"
            accessibilityState={{ checked: amTermin }}
            accessibilityLabel={`Zum Termin ${zumTermin}`}
            onPress={() => {
              hapticSelect();
              setAmTermin((v) => !v);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}
          >
            <CalendarDays size={18} color={amTermin ? colors.teal : colors.text3} strokeWidth={2} />
            <Type variant="body" style={{ flex: 1 }}>Zum Termin „{zumTermin}“</Type>
            <SchalterBild an={amTermin} />
          </PressableScale>
        )}

        {target.kind === 'notiz' && ablagen.length > 0 && (
          <View style={{ gap: Spacing.xs }}>
            <Type variant="label" tone="text2">Ordner</Type>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              <Chip label="Ohne Ordner" active={!ablage} onPress={() => setAblage(undefined)} />
              {ablagen.map((o) => (
                <Chip key={o} label={o} active={ablage === o} onPress={() => setAblage(o)} />
              ))}
            </View>
          </View>
        )}

        {buchung && (
          <View style={{ gap: Spacing.xs }}>
            <Type variant="label" tone="text2">Kategorie</Type>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {kategorien
                .filter((k) => k.art === (buchung.art === 'einnahme' ? 'ein' : 'aus'))
                .map((k) => (
                  <Chip key={k.id} label={k.name} active={kategorie === k.name} onPress={() => setKategorie(k.name)} />
                ))}
            </View>
          </View>
        )}

        {target.kind === 'aufgabe' && lists.length > 0 && (
          <View style={{ gap: Spacing.xs }}>
            <Type variant="label" tone="text2">Liste</Type>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              <Chip label="Eingang" active={!liste} onPress={() => setListe(undefined)} />
              {lists
                .filter((l) => !l.deletedAt && l.id !== 'default')
                .map((l) => (
                  <Chip key={l.id} label={l.name} active={liste === l.name} onPress={() => setListe(l.name)} />
                ))}
            </View>
          </View>
        )}
      </View>
    </BottomSheet>
  );
}
