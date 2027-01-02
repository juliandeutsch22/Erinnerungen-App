// BuchungSheet.tsx — eine Ausgabe oder Einnahme eintragen und ändern. Bei etwas
// Regelmäßigem sagt das Segment oben, wofür die Änderung gilt; Vergangenes bleibt
// stehen, solange man nicht „Alle“ wählt.
import { useRouter } from 'expo-router';
import { CalendarDays, FolderOpen, ListTodo, Repeat, Trash2, UserRound, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { InsetField } from '@/components/InsetField';
import { KeyboardDoneBar, keyboardDoneProps } from '@/components/KeyboardDone';
import { MiniCalendar } from '@/components/MiniCalendar';
import { PersonWahl } from '@/components/PersonWahl';
import { PhotoStrip } from '@/components/PhotoStrip';
import { PressableScale } from '@/components/PressableScale';
import { Segment } from '@/components/Segment';
import { ChipWrap, DetailRow, Expanded, Group, RowDivider, Weg } from '@/components/SheetParts';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { WiederholungWahl } from '@/components/WiederholungWahl';
import { Klapp } from '@/components/Zeile';
import { useBuchungen, useHaushaltTun } from '@/data/haushaltQueries';
import { DEFAULT_LIST_ID } from '@/data/ListRepository';
import { usePeople } from '@/data/personQueries';
import { useLists, useTasks } from '@/data/queries';
import type { Buchung, NeueBuchung, Rrule } from '@/data/types';
import { anchorWeekdayRrule, echterTag, formatDatum, formatDueDate, isWeekdayRule, rruleLabel } from '@/lib/dates';
import type { Mal } from '@/lib/fenster';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { belegeVon, betragFeld, type BuchungFelder, kategorieVon, kategorieVorschlag, leseBetrag } from '@/lib/haushalt';
import { useEntwurf } from '@/lib/verlassen';
import { webNoOutline } from '@/theme/layout';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

import { kategorieIcon } from './icons';

type Umfang = 'mal' | 'ab' | 'alle';
type Fach = 'kategorie' | 'datum' | 'rrule' | 'person' | 'liste';

export function BuchungSheet({
  buchung,
  mal,
  umfang: umfangVorgabe = 'mal',
  vorgabe,
  onAngelegt,
  onClose,
}: {
  /** null = neu. */
  buchung: Buchung | null;
  /** Welches Mal angetippt wurde. */
  mal?: Mal;
  umfang?: 'mal' | 'ab';
  /** Womit eine neue beginnt (aus einer Aufgabe, von einer Person …). */
  vorgabe?: Partial<NeueBuchung>;
  onAngelegt?: () => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const tun = useHaushaltTun();
  const { data: buchungen } = useBuchungen();
  const { data: people } = usePeople();
  const { data: lists } = useLists();
  const { data: tasks } = useTasks();
  const kategorien = useSettings((s) => s.haushaltKategorien);

  const serie = buchung !== null && buchung.rrule !== null;
  const anfang: Partial<NeueBuchung> = buchung ?? vorgabe ?? {};
  const [umfang, setUmfang] = useState<Umfang>(umfangVorgabe);
  // Je nach Umfang stehen Betrag und Tag für etwas anderes: dieses Mal, die Serie
  // ab hier, die Serie von Anfang an.
  const start = (u: Umfang) => ({
    betrag: !anfang.betrag ? '' : betragFeld(serie && u === 'mal' && mal ? mal.betrag : anfang.betrag),
    datum: serie && u !== 'alle' && mal ? mal.tag : anfang.datum ? echterTag(anfang.datum) : today,
  });
  const [betrag, setBetrag] = useState(start(umfangVorgabe).betrag);
  const [datum, setDatum] = useState(start(umfangVorgabe).datum);
  const [art, setArt] = useState<Buchung['art']>(anfang.art ?? 'aus');
  const [titel, setTitel] = useState(anfang.titel ?? '');
  const [notiz, setNotiz] = useState(anfang.notiz ?? '');
  /** Selbst gewählt; sonst gilt der Vorschlag aus dem Titel. */
  const [gewaehlt, setGewaehlt] = useState<string | null>(anfang.kategorie ?? null);
  const [rrule, setRrule] = useState<Rrule | null>(anfang.rrule ?? null);
  const [bis, setBis] = useState<string | null>(anfang.bis ?? null);
  const [personId, setPersonId] = useState<string | null>(anfang.personId ?? null);
  const [listId, setListId] = useState<string | null>(anfang.listId ?? null);
  const [taskId, setTaskId] = useState<string | null>(anfang.taskId ?? null);
  const [fach, setFach] = useState<Fach | null>(null);
  const [sicher, setSicher] = useState(false);

  const waehleUmfang = (u: Umfang) => {
    const [alt, neu] = [start(umfang), start(u)];
    if (betrag === alt.betrag) setBetrag(neu.betrag);
    if (datum === alt.datum) setDatum(neu.datum);
    setSicher(false);
    setFach(null);
    setUmfang(u);
  };
  const klappe = (f: Fach) => {
    hapticSelect();
    setFach((alt) => (alt === f ? null : f));
  };

  const cent = leseBetrag(betrag);
  const moegliche = kategorien.filter((k) => k.art === art);
  const vorschlag = useMemo(() => kategorieVorschlag(titel, art, buchungen ?? [], kategorien), [titel, art, buchungen, kategorien]);
  const kategorie = kategorieVon(kategorien, { kategorie: moegliche.some((k) => k.id === gewaehlt) ? gewaehlt! : vorschlag, art });
  const person = (people ?? []).find((p) => p.id === personId);
  const waehlbareListen = (lists ?? []).filter((l) => l.id !== DEFAULT_LIST_ID);
  const liste = waehlbareListen.find((l) => l.id === listId);
  const aufgabe = (tasks ?? []).find((t) => t.id === taskId);

  const felder = (): BuchungFelder => ({
    betrag: cent ?? 0,
    art,
    titel: titel.trim() || kategorie.name,
    kategorie: kategorie.id,
    // „Jeden Montag“ beginnt an einem Montag.
    datum: isWeekdayRule(rrule) ? anchorWeekdayRrule(datum, rrule) : datum,
    rrule,
    bis: rrule ? bis : null,
    notiz: notiz.trim() || null,
    personId,
    listId,
    taskId,
  });
  // Der Umfang allein ändert noch nichts: Betrag und Tag zählen gegen seinen Ausgangswert.
  const entwurf = useEntwurf([betrag === start(umfang).betrag ? null : cent, art, titel.trim(), gewaehlt, datum === start(umfang).datum ? null : datum, rrule, bis, notiz.trim(), personId, listId, taskId]);

  const sichern = () => {
    if (cent === null) return;
    const f = felder();
    if (!buchung) {
      hapticSuccess();
      void tun.anlegen(f);
      onAngelegt?.();
    } else if (!serie || !mal) void tun.aendern(buchung, f);
    else if (umfang === 'ab') void tun.abJetzt(buchung, mal, f);
    else if (umfang === 'alle') void tun.aendern(buchung, f);
    else {
      const nurBetrag =
        f.datum === mal.tag && f.art === buchung.art && f.titel === buchung.titel && f.kategorie === buchung.kategorie && f.notiz === buchung.notiz && f.personId === buchung.personId && f.listId === buchung.listId && f.taskId === buchung.taskId;
      void (nurBetrag ? tun.diesesMal(buchung, mal.tag, f.betrag) : tun.malAnders(buchung, mal.tag, f));
    }
  };
  const save = () => {
    if (cent === null) return;
    if (entwurf.geaendert || !buchung) sichern();
    onClose();
  };
  const schliessen = () => {
    if (cent !== null) entwurf.verworfen(buchung ? 'Änderungen verworfen' : 'Eintrag verworfen', sichern);
    onClose();
  };
  /** Einer Verknüpfung folgen: was offen ist, wird gesichert. */
  const geheZu = (weg: string) => {
    if (cent !== null && entwurf.geaendert) sichern();
    onClose();
    router.push(weg as never);
  };
  const loeschen = () => {
    if (!buchung) return;
    if (!sicher) {
      hapticSelect();
      setSicher(true);
      return;
    }
    if (!serie || !mal || umfang === 'alle') void tun.loeschen(buchung);
    else if (umfang === 'mal') void tun.diesesMal(buchung, mal.tag, null);
    else void tun.beenden(buchung, mal.tag);
    onClose();
  };
  const loeschText = !serie || umfang === 'alle' ? (serie ? 'Ganze Serie löschen' : 'Löschen') : umfang === 'mal' ? 'Dieses Mal streichen' : 'Ab hier beenden';

  const footer = (
    <View>
      <GlassButton accessibilityLabel={buchung ? 'Eintrag sichern' : 'Eintragen'} onPress={save} disabled={cent === null}>
        <Type variant="label" tone="auf">{buchung ? 'Sichern' : 'Eintragen'}</Type>
      </GlassButton>
      {buchung && (
        <PressableScale
          accessibilityLabel={sicher ? `${loeschText} bestätigen` : loeschText}
          onPress={loeschen}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, paddingVertical: Spacing.md }}
        >
          <Trash2 size={16} color={colors.danger} strokeWidth={2} />
          <Type variant="label" tone="danger">{sicher ? `${loeschText}? Tippe erneut.` : loeschText}</Type>
        </PressableScale>
      )}
    </View>
  );

  return (
    <BottomSheet visible title={buchung ? (buchung.art === 'ein' ? 'Einnahme' : 'Ausgabe') : 'Neuer Eintrag'} onClose={schliessen} footer={footer}>
      <View style={{ gap: Spacing.md }}>
        {serie && (
          <View style={{ gap: Spacing.xs }}>
            <Segment
              werte={[
                { value: 'mal', label: 'Dieses Mal' },
                { value: 'ab', label: 'Ab jetzt' },
                { value: 'alle', label: 'Alle' },
              ]}
              wert={umfang}
              onWahl={waehleUmfang}
            />
            <Type variant="caption" tone="text3">
              {umfang === 'mal' ? `Gilt nur für den ${formatDatum(mal?.tag ?? datum, today)}.` : umfang === 'ab' ? 'Was davor war, bleibt, wie es ist.' : 'Ändert auch, was schon vergangen ist.'}
            </Type>
          </View>
        )}

        <Segment
          werte={[
            { value: 'aus', label: 'Ausgabe' },
            { value: 'ein', label: 'Einnahme' },
          ]}
          wert={art}
          onWahl={setArt}
        />

        <View>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.xs }}>
            <TextInput
              value={betrag}
              onChangeText={(t) => setBetrag(t.replace(/[^\d.,]/g, '').slice(0, 14))}
              placeholder="0,00"
              placeholderTextColor={colors.text3}
              keyboardType="decimal-pad"
              autoFocus={!buchung && !anfang.betrag}
              selectTextOnFocus
              accessibilityLabel="Betrag in Euro"
              {...keyboardDoneProps}
              style={[{ flex: 1, minWidth: 0, fontSize: T.xxl, fontWeight: '500', fontVariant: ['tabular-nums'], color: colors.text, paddingVertical: Spacing.xs }, webNoOutline]}
            />
            <Type variant="heading" tone="text3">€</Type>
          </View>
          <Klapp offen={betrag.trim() !== '' && cent === null}><Type variant="caption" tone="warning">Das ist kein Betrag. So geht es: 12,50</Type></Klapp>
          <TextInput
            value={titel}
            onChangeText={setTitel}
            placeholder={art === 'ein' ? 'Woher? (z. B. Gehalt)' : 'Wofür? (z. B. Billa)'}
            placeholderTextColor={colors.text3}
            autoFocus={!buchung && !!anfang.betrag && !anfang.titel}
            returnKeyType="done"
            onSubmitEditing={save}
            accessibilityLabel="Wofür"
            style={[{ fontSize: T.lg, color: colors.text, paddingVertical: Spacing.sm }, webNoOutline]}
          />
          <TextInput
            value={notiz}
            onChangeText={setNotiz}
            placeholder="Notiz"
            placeholderTextColor={colors.text3}
            multiline
            accessibilityLabel="Notiz"
            {...keyboardDoneProps}
            style={[{ fontSize: T.md, color: colors.text2, paddingVertical: Spacing.xs, minHeight: 36 }, webNoOutline]}
          />
        </View>

        <Group>
          <DetailRow icon={kategorieIcon(kategorie.icon)} iconColor={colors.teal} label="Kategorie" value={kategorie.name} valueTone="teal" expanded={fach === 'kategorie'} onPress={() => klappe('kategorie')} />
          <Klapp offen={fach === 'kategorie'}><Expanded>
            <ChipWrap>
              {moegliche.map((k) => (
                <Chip key={k.id} icon={kategorieIcon(k.icon)} label={k.name} active={k.id === kategorie.id} onPress={() => setGewaehlt(k.id)} />
              ))}
            </ChipWrap>
          </Expanded></Klapp>
          <RowDivider />

          <DetailRow icon={CalendarDays} iconColor={colors.teal} label={serie && umfang === 'alle' ? 'Beginnt' : 'Datum'} value={formatDueDate(datum, today)} valueTone="teal" expanded={fach === 'datum'} onPress={() => klappe('datum')} />
          <Klapp offen={fach === 'datum'}><Expanded>
            <InsetField style={{ padding: Spacing.sm }}>
              <MiniCalendar
                selected={datum}
                onSelect={(t) => {
                  setDatum(t);
                  if (bis && bis < t) setBis(null);
                }}
              />
            </InsetField>
          </Expanded></Klapp>

          {/* „Nur dieses Mal“ hat keinen Takt. */}
          <Klapp offen={!(serie && umfang === 'mal')}>
              <RowDivider />
              <DetailRow
                icon={Repeat}
                iconColor={rrule ? colors.teal : colors.text3}
                label="Wiederholung"
                value={rrule ? rruleLabel(rrule) + (bis ? ` bis ${formatDatum(bis, today)}` : '') : 'Einmalig'}
                valueTone={rrule ? 'teal' : 'text3'}
                expanded={fach === 'rrule'}
                onPress={() => klappe('rrule')}
              />
              <Klapp offen={fach === 'rrule'}><Expanded>
                <WiederholungWahl
                  rrule={rrule}
                  until={bis}
                  ab={datum}
                  fuer="buchung"
                  einheit="m"
                  onWahl={(r, b) => {
                    setRrule(r);
                    setBis(b);
                  }}
                />
              </Expanded></Klapp>
          </Klapp>
          <RowDivider />

          <DetailRow icon={UserRound} iconColor={person ? colors.teal : colors.text3} label="Person" value={person?.name ?? 'Niemand'} valueTone={person ? 'teal' : 'text3'} expanded={fach === 'person'} onPress={() => klappe('person')} />
          <Klapp offen={fach === 'person'}><Expanded>
            <PersonWahl selected={personId} onSelect={setPersonId} />
            {person && <Weg label={`„${person.name}“ öffnen`} onPress={() => geheZu(`/person/${person.id}`)} />}
          </Expanded></Klapp>

          {(waehlbareListen.length > 0 || liste) && (
            <>
              <RowDivider />
              <DetailRow icon={FolderOpen} iconColor={liste ? colors.teal : colors.text3} label="Liste" value={liste?.name ?? 'Keine'} valueTone={liste ? 'teal' : 'text3'} expanded={fach === 'liste'} onPress={() => klappe('liste')} />
              <Klapp offen={fach === 'liste'}><Expanded>
                <ChipWrap>
                  <Chip label="Keine" active={!liste} onPress={() => setListId(null)} />
                  {waehlbareListen.map((l) => (
                    <Chip key={l.id} label={l.name} active={l.id === listId} onPress={() => setListId(l.id)} />
                  ))}
                </ChipWrap>
                {liste && <Weg label={`„${liste.name}“ öffnen`} onPress={() => geheZu(`/liste/${liste.id}`)} />}
              </Expanded></Klapp>
            </>
          )}

          <Klapp offen={!!aufgabe}>
              <RowDivider />
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <PressableScale
                  accessibilityLabel={`Aufgabe „${aufgabe?.title ?? ''}“ öffnen`}
                  onPress={() => aufgabe && geheZu(`/aufgabe/${aufgabe.id}`)}
                  pressedScale={0.99}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md }}
                >
                  <ListTodo size={18} color={colors.teal} strokeWidth={2} />
                  <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{aufgabe?.title}</Type>
                </PressableScale>
                <PressableScale accessibilityLabel="Aufgabe lösen" onPress={() => setTaskId(null)} style={{ padding: Spacing.md }}>
                  <X size={15} color={colors.text3} strokeWidth={2} />
                </PressableScale>
              </View>
          </Klapp>
        </Group>

        {/* Erst wenn es den Eintrag gibt — davor hingen die Fotos an nichts. */}
        {buchung && <PhotoStrip eventId={belegeVon(buchung.id)} randAusgleich={0} titel={serie ? 'Belege der ganzen Serie' : 'Belege'} />}
      </View>
      <KeyboardDoneBar />
    </BottomSheet>
  );
}
