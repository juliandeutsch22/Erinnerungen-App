// TaskEditorSheet.tsx — Aufgaben-Editor als Glass-Bottom-Sheet (Fahrplan §4).
// Aufbau nach iOS-Muster: Titel + Notiz immer sichtbar, darunter kompakte
// Detail-Zeilen (Liste / Fällig / Wiederholung / Flagge) mit aktuellem Wert,
// die erst beim Antippen ihre Chips aufklappen — keine Chip-Wand. Der
// Primär-Button sitzt fest im Sheet-Footer. Löschen zweistufig.
import { useRouter } from 'expo-router';
import { CalendarDays, CalendarX2, Clock, Flag, Hourglass, Link2, ListChecks, Moon, MoreHorizontal, PauseCircle, Plus, Repeat, Tag as TagIcon, Trash2, UserRound, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { KeyboardDoneBar, keyboardDoneProps } from '@/components/KeyboardDone';
import { LinkedChats } from '@/components/LinkedChats';
import { Kosten } from '@/components/haushalt/Kosten';
import { LinkedNotes } from '@/components/LinkedNotes';
import { listIcon } from '@/components/listMeta';
import { Seam } from '@/components/Seam';
import { MiniCalendar } from '@/components/MiniCalendar';
import { PersonWahl } from '@/components/PersonWahl';
import { SchalterBild } from '@/components/Schalter';
import { PressableScale } from '@/components/PressableScale';
import { ChipWrap, DetailRow, Expanded, Group, RowDivider, Weg } from '@/components/SheetParts';
import { TaskCheck } from '@/components/TaskCheck';
import { TimeField } from '@/components/TimeField';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { useStrich } from '@/components/DurchStrich';
import { WiederholungWahl } from '@/components/WiederholungWahl';
import { Klapp, Zeile } from '@/components/Zeile';
import { useTermin } from '@/data/calendarQueries';
import { usePeople } from '@/data/personQueries';
import { useCreateTask, useDeleteTask, useLists, useTasks, useUpdateTask } from '@/data/queries';
import type { Rrule, Subtask, Task } from '@/data/types';
import { newId, normalizeTag } from '@/data/types';
import { anchorWeekdayRrule, formatDatum, formatDueDate, rruleLabel, toDateStr } from '@/lib/dates';
import { tagCounts } from '@/lib/taskFilters';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { terminWeg } from '@/lib/terminWeg';
import { buchungAusAufgabe } from '@/lib/haushaltAufgabe';
import { useEntwurf } from '@/lib/verlassen';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { useSettings } from '@/theme/settings.store';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

type Section = 'list' | 'due' | 'repeat' | 'span' | 'waiting' | 'person';

export function TaskEditorSheet({
  task,
  defaultListId,
  defaultDueDate,
  defaultPersonId,
  defaultTitle,
  onClose,
  onSaved,
}: {
  /** null = neue Aufgabe. */
  task: Task | null;
  defaultListId?: string;
  defaultDueDate?: string | null;
  /** Neue Aufgabe von der Seite einer Person aus. */
  defaultPersonId?: string;
  /**
   * Starttitel für eine NEUE Aufgabe — das, was schon in der EINEN Zeile
   * stand, als der ausführliche Weg aufgerufen wurde. Damit sind die beiden
   * Wege keine Konkurrenz, sondern eine Steigerung: unten anfangen, oben
   * weitermachen. Beim BEARBEITEN wirkungslos (der Titel gehört der Aufgabe).
   */
  defaultTitle?: string;
  onClose: () => void;
  /** Wurde wirklich etwas angelegt/gesichert? Erst dann darf der Aufrufer die
   *  Zeile leeren — bei „abbrechen" bleibt der Entwurf, wo er war. */
  onSaved?: () => void;
}) {
  const strich = useStrich();
  const colors = useColors();
  const ton = useListenTon();
  const today = useToday();
  const { data: lists } = useLists();
  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const defaultDueTime = useSettings((s) => s.defaultDueTime);

  const [title, setTitle] = useState(task?.title ?? defaultTitle ?? '');
  const [note, setNote] = useState(task?.note ?? '');
  const [listId, setListId] = useState(task?.listId ?? defaultListId ?? lists?.[0]?.id ?? 'default');
  const [dueDate, setDueDate] = useState<string | null>(task?.dueDate ?? defaultDueDate ?? null);
  const [dueTime, setDueTime] = useState<string | null>(task?.dueTime ?? null);
  const [rrule, setRrule] = useState<Rrule | null>(task?.rrule ?? null);
  const [rruleUntil, setRruleUntil] = useState<string | null>(task?.rruleUntil ?? null);
  const [evening, setEvening] = useState<boolean>(task?.evening ?? false);
  const [startDate, setStartDate] = useState<string | null>(task?.startDate ?? null);
  const [waiting, setWaiting] = useState<boolean>(task?.waiting ?? false);
  const [waitingFor, setWaitingFor] = useState(task?.waitingFor ?? '');
  const [personId, setPersonId] = useState<string | null>(task?.personId ?? defaultPersonId ?? null);
  const [expiresOn, setExpiresOn] = useState<string | null>(task?.expiresOn ?? null);
  const [eventId, setEventId] = useState<string | null>(task?.eventId ?? null);
  const { data: termin } = useTermin(eventId, task?.dueDate ?? undefined);
  const router = useRouter();
  // Fällig, Start und Verfall dürfen sich nicht widersprechen — sonst wäre die
  // Aufgabe gleich nach dem Sichern verschwunden. Das zuletzt Gewählte gilt.
  const waehleFaellig = (d: string) => {
    setDueDate(d);
    if (startDate && d < startDate) setStartDate(null);
    if (expiresOn && d > expiresOn) setExpiresOn(null);
  };
  const waehleStart = (d: string) => {
    setStartDate(d);
    if (dueDate && dueDate < d) setDueDate(d);
    if (expiresOn && expiresOn < d) setExpiresOn(null);
  };
  const waehleVerfall = (d: string) => {
    setExpiresOn(d);
    if (dueDate && dueDate > d) setDueDate(d);
    if (startDate && startDate > d) setStartDate(null);
  };
  const [flagged, setFlagged] = useState(task?.flagged ?? false);
  const [tags, setTags] = useState<string[]>(task?.tags ?? []);
  const [tagDraft, setTagDraft] = useState('');
  const [subtasks, setSubtasks] = useState<Subtask[]>(task?.subtasks ?? []);
  const [subDraft, setSubDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Neue Aufgabe: Fällig direkt offen (häufigste Aktion); Bearbeiten: alles kompakt.
  const [section, setSection] = useState<Section | null>(task === null ? 'due' : null);
  /**
   * „Mehr": die selten gebrauchten Zeilen. Eine Zeile MIT Inhalt zeigt sich
   * immer — sonst wäre ein gesetzter Zeitraum plötzlich unsichtbar, und das
   * Aufräumen hätte eine Funktion gekostet statt Platz zu schaffen.
   */
  const [mehr, setMehr] = useState(false);

  const canSave = title.trim().length > 0;
  const isEdit = task !== null;
  const haushalt = useSettings((s) => s.haushalt);
  const hasAssistantKey = useSettings((s) => s.geminiApiKey.length > 0);

  const toggleSection = (s: Section) => {
    hapticSelect();
    setSection((cur) => (cur === s ? null : s));
  };

  // Uhrzeit an/aus: an → Standard-Uhrzeit (Datum notfalls heute), aus → keine.
  const toggleTime = () => {
    hapticSelect();
    if (dueTime !== null) {
      setDueTime(null);
    } else {
      if (!dueDate) waehleFaellig(today);
      setDueTime(defaultDueTime);
    }
  };

  const currentList = useMemo(() => (lists ?? []).find((l) => l.id === listId), [lists, listId]);
  const { data: people } = usePeople();
  const currentPerson = useMemo(() => (people ?? []).find((p) => p.id === personId), [people, personId]);
  const personLabel = currentPerson ? currentPerson.name : 'Niemand';
  // Kurzform für die zugeklappte Zeile — die ausführliche Beschriftung steht
  // an der Aufgabe selbst (taskLogic.waitingLabel).
  const waitingLabelKurz = !waiting ? 'Nein' : waitingFor.trim() ? waitingFor.trim() : 'Ja';

  const dueLabel = dueDate ? formatDueDate(dueDate, today) + (dueTime ? `, ${dueTime}` : '') : 'Kein Datum';
  // Beschriftung der Lebensspanne: „ab …", „bis …" oder beides.
  const spanLabel = startDate
    ? expiresOn
      ? `${formatDueDate(startDate, today)} – ${formatDueDate(expiresOn, today)}`
      : `ab ${formatDueDate(startDate, today)}`
    : expiresOn
      ? `bis ${formatDueDate(expiresOn, today)}`
      : 'Immer';

  // Tag-Vorschläge aus dem Bestand (die noch nicht gewählt sind).
  const { data: allTasks } = useTasks();
  const suggestions = useMemo(
    () => tagCounts(allTasks ?? []).map((t) => t.tag).filter((t) => !tags.includes(t)).slice(0, 6),
    [allTasks, tags],
  );

  const addTag = (raw: string) => {
    const tag = normalizeTag(raw);
    if (tag && !tags.includes(tag)) setTags((prev) => [...prev, tag]);
    setTagDraft('');
  };
  const addSubtask = (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setSubtasks((prev) => [...prev, { id: newId(), title: t, done: false }]);
    setSubDraft('');
  };

  const aendereSchritt = (id: string, patch: Partial<Subtask>) => setSubtasks((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const entferneSchritt = (id: string) => setSubtasks((prev) => prev.filter((x) => x.id !== id));

  /** Was gesichert würde — auch der Maßstab dafür, ob sich etwas geändert hat. */
  const stand = () => {
    // Nur gültige Uhrzeiten übernehmen — halbe Eingaben („9:3", Text) verfallen.
    const validTime = dueTime && /^\d{2}:\d{2}$/.test(dueTime) ? dueTime : null;
    // Uhrzeit ohne Datum → heute; Wiederholung braucht ein Datum. Bei festen
    // Wochentagen rückt das ABGELEITETE Datum auf den nächsten gewählten Tag —
    // ein selbst ausgesuchtes Datum bleibt unangetastet.
    const finalDate = dueDate ?? (validTime || rrule ? anchorWeekdayRrule(today, rrule) : null);
    // Offener Entwurf im Eingabefeld nicht verschlucken.
    const finalTags = tagDraft.trim() ? [...tags, normalizeTag(tagDraft)].filter((v, i, a) => v && a.indexOf(v) === i) : tags;
    // Ein leer geräumter Schritt fällt weg, auch wenn sein Feld noch offen ist.
    const schritte = subtasks.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title);
    const finalSubs = subDraft.trim() ? [...schritte, { id: newId(), title: subDraft.trim(), done: false }] : schritte;
    return {
      title: title.trim(),
      note: note.trim() ? note.trim() : null,
      listId,
      dueDate: finalDate,
      dueTime: finalDate ? validTime : null,
      startDate,
      expiresOn,
      // Mit Uhrzeit hat die Aufgabe ihren Platz — dann ist „Abends" gegenstandslos.
      evening: dueTime === null ? evening : false,
      waiting,
      // Der Text ist rein beschreibend — ohne Wartezustand hat er keinen Sinn
      // und würde beim nächsten Öffnen einen Zustand vortäuschen.
      waitingFor: waiting && waitingFor.trim() ? waitingFor.trim() : null,
      personId,
      rrule: finalDate ? rrule : null,
      rruleUntil: finalDate && rrule ? rruleUntil : null,
      flagged,
      tags: finalTags,
      subtasks: finalSubs,
      eventId,
    };
  };
  const entwurf = useEntwurf({ ...stand(), subtasks: [subtasks, subDraft.trim()] });
  const sichern = () => {
    if (isEdit) {
      updateTask.mutate({ id: task.id, patch: stand() });
    } else {
      createTask.mutate(stand());
      hapticSuccess();
    }
    onSaved?.();
  };
  const save = () => {
    if (!canSave) return;
    sichern();
    onClose();
  };
  const schliessen = () => {
    if (canSave) entwurf.verworfen(isEdit ? 'Änderungen verworfen' : 'Aufgabe verworfen', sichern);
    onClose();
  };
  /** Einer Verknüpfung folgen: Getipptes wird vorher gesichert. */
  const verlassen = () => {
    if (canSave && entwurf.geaendert) sichern();
    onClose();
  };
  const geheZu = (ziel: `/liste/${string}` | `/person/${string}` | ReturnType<typeof terminWeg>) => {
    hapticSelect();
    verlassen();
    router.push(ziel);
  };

  // Was gerade offen ist, bleibt auch: sonst klappte es beim Leeren unter dem Finger weg.
  const hatZeitraum = startDate !== null || expiresOn !== null || section === 'span';
  const hatWarten = waiting || section === 'waiting';
  const hatWiederholung = rrule !== null || section === 'repeat';
  /** Ist ohnehin alles zu sehen, braucht es den Aufklapper nicht. */
  const alleWeiteren = hatZeitraum && hatWarten && hatWiederholung && flagged;

  const footer = (
    <View>
      <GlassButton accessibilityLabel={isEdit ? 'Änderungen sichern' : 'Aufgabe hinzufügen'} onPress={save} disabled={!canSave}>
        <Type variant="label" tone="auf">{isEdit ? 'Sichern' : 'Hinzufügen'}</Type>
      </GlassButton>
      {isEdit && (
        <PressableScale
          accessibilityLabel={confirmDelete ? 'Löschen bestätigen' : 'Aufgabe löschen'}
          onPress={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              return;
            }
            deleteTask.mutate(task.id);
            onClose();
          }}
          style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, marginTop: Spacing.xs }}
        >
          <Trash2 size={15} color={confirmDelete ? colors.danger : colors.text3} strokeWidth={2} />
          <Type variant="label" tone={confirmDelete ? 'danger' : 'text3'}>
            {confirmDelete ? 'In den Papierkorb? Tippe erneut.' : 'Löschen'}
          </Type>
        </PressableScale>
      )}
    </View>
  );

  const ListIcon = currentList ? listIcon(currentList.icon) : undefined;

  return (
    <BottomSheet visible title={isEdit ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'} onClose={schliessen} footer={footer}>
      {/* Titel */}
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Was liegt an?"
        placeholderTextColor={colors.text3}
        autoFocus={!isEdit}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Titel"
        style={[
          { fontSize: T.xl, fontWeight: '500', color: colors.text, paddingVertical: Spacing.sm },
          webNoOutline,
        ]}
      />
      {/* Notiz */}
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Notiz"
        placeholderTextColor={colors.text3}
        multiline
        accessibilityLabel="Notiz"
        {...keyboardDoneProps}
        style={[
          { fontSize: T.md, color: colors.text2, paddingVertical: Spacing.sm, marginBottom: Spacing.sm, minHeight: 36 },
          webNoOutline,
        ]}
      />

      {/* Unteraufgaben — Checkliste innerhalb der Aufgabe. */}
      <View style={{ gap: Spacing.xs, marginBottom: Spacing.sm }}>
        {subtasks.map((s) => (
          <Zeile key={s.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              <TaskCheck
                checked={s.done}
                accessibilityLabel={`${s.title} ${s.done ? 'wieder öffnen' : 'erledigen'}`}
                onToggle={(next) => aendereSchritt(s.id, { done: next })}
              />
              {/* Mehrzeilig, damit ein langer Schritt ganz zu lesen ist; Enter schließt ihn ab. */}
              <TextInput
                value={s.title}
                onChangeText={(t) => aendereSchritt(s.id, { title: t.replace(/\s*\n\s*/g, ' ') })}
                onBlur={() => {
                  if (!s.title.trim()) entferneSchritt(s.id);
                }}
                multiline
                blurOnSubmit
                onSubmitEditing={() => {}}
                returnKeyType="done"
                accessibilityLabel={`Schritt „${s.title}" bearbeiten`}
                style={[{ flex: 1, fontSize: T.md, color: colors.text, paddingVertical: Spacing.xs }, strich(s.done), webNoOutline]}
              />
              <PressableScale
                accessibilityLabel={`Schritt „${s.title}" entfernen`}
                onPress={() => entferneSchritt(s.id)}
                style={{ padding: Spacing.xs }}
              >
                <X size={15} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            </View>
          </Zeile>
        ))}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <ListChecks size={18} color={colors.text3} strokeWidth={2} />
          <TextInput
            value={subDraft}
            onChangeText={setSubDraft}
            placeholder="Schritt hinzufügen"
            placeholderTextColor={colors.text3}
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={() => addSubtask(subDraft)}
            accessibilityLabel="Schritt hinzufügen"
            style={[{ flex: 1, fontSize: T.md, color: colors.text, paddingVertical: Spacing.xs }, webNoOutline]}
          />
          {subDraft.trim().length > 0 && (
            <PressableScale accessibilityLabel="Schritt übernehmen" onPress={() => addSubtask(subDraft)} style={{ padding: Spacing.xs }}>
              <Plus size={18} color={colors.teal} strokeWidth={2.4} />
            </PressableScale>
          )}
        </View>
      </View>
      {/* Gruppierte Detail-Zeilen — iOS-Grouped-Look statt frei schwebender Zeilen. */}
      <Group>
        {(lists?.length ?? 0) > 1 && (
          <>
            <DetailRow
              icon={ListIcon ?? CalendarDays}
              iconColor={currentList ? ton(currentList.color) : colors.text3}
              label="Liste"
              value={currentList?.name ?? '—'}
              valueTone="text2"
              expanded={section === 'list'}
              onPress={() => toggleSection('list')}
            />
            <Klapp offen={section === 'list'}><Expanded>
                <ChipWrap>
                  {(lists ?? []).map((l) => (
                    <Chip key={l.id} label={l.name} active={listId === l.id} onPress={() => setListId(l.id)} />
                  ))}
                </ChipWrap>
                {isEdit && currentList && <Weg label={`„${currentList.name}“ öffnen`} onPress={() => geheZu(`/liste/${currentList.id}`)} />}
              </Expanded></Klapp>
            <RowDivider />
          </>
        )}

        {/* Fällig: Datum + Uhrzeit gemeinsam (gehören zusammen). */}
        <DetailRow
          icon={CalendarDays}
          iconColor={dueDate ? colors.teal : colors.text3}
          label="Fällig"
          value={dueLabel}
          valueTone={dueDate ? 'teal' : 'text3'}
          expanded={section === 'due'}
          onPress={() => toggleSection('due')}
        />
        <Klapp offen={section === 'due'}><Expanded>
            <View style={{ gap: Spacing.md }}>
              {/* Datum direkt im Kalender antippen — keine Schnell-Chips. */}
              <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, padding: Spacing.sm }}>
                <MiniCalendar selected={dueDate} onSelect={waehleFaellig} />
              </View>

              {/* Uhrzeit: Schalter + natives Rad (statt Presets). */}
              <View style={{ gap: Spacing.sm }}>
                <PressableScale
                  accessibilityRole="switch"
                  accessibilityState={{ checked: dueTime !== null }}
                  accessibilityLabel={dueTime !== null ? 'Uhrzeit entfernen' : 'Uhrzeit hinzufügen'}
                  onPress={toggleTime}
                  pressedScale={0.99}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs }}
                >
                  <Clock size={18} color={dueTime !== null ? colors.teal : colors.text3} strokeWidth={2} />
                  <Type variant="body" style={{ flex: 1 }}>Uhrzeit</Type>
                  <SchalterBild an={dueTime !== null} />
                </PressableScale>
                <Klapp offen={dueTime !== null}>
                  <TimeField value={dueTime ?? defaultDueTime} onChange={setDueTime} accessibilityLabel="Uhrzeit wählen" />
                </Klapp>
                {/* Ohne Uhrzeit: gehört es in den Tag oder in den Abend? */}
                <Klapp offen={dueTime === null}>
                  <PressableScale
                    accessibilityRole="switch"
                    accessibilityState={{ checked: evening }}
                    accessibilityLabel={evening ? 'Nicht mehr für den Abend' : 'Für den Abend'}
                    onPress={() => {
                      hapticSelect();
                      setEvening((v) => !v);
                    }}
                    pressedScale={0.99}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs }}
                  >
                    <Moon size={18} color={evening ? colors.teal : colors.text3} strokeWidth={2} />
                    <Type variant="body" style={{ flex: 1 }}>Abends</Type>
                    <SchalterBild an={evening} />
                  </PressableScale>
                </Klapp>
              </View>

              {/* Datum wieder entfernen (dezenter Text-Link statt Chip). */}
              <Klapp offen={dueDate !== null}>
                <PressableScale
                  accessibilityLabel="Datum entfernen"
                  onPress={() => {
                    hapticSelect();
                    setDueDate(null);
                    setDueTime(null);
                    setRrule(null);
                    setRruleUntil(null);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.xs, paddingVertical: Spacing.xs }}
                >
                  <CalendarX2 size={15} color={colors.text3} strokeWidth={2} />
                  <Type variant="label" tone="text3">Datum entfernen</Type>
                </PressableScale>
              </Klapp>
            </View>
          </Expanded></Klapp>
        <RowDivider />

        {/* Zu welchem Termin gehört das? Nur da, wenn es einen gibt. */}
        <Klapp offen={eventId !== null}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <PressableScale
                accessibilityLabel={`Termin „${termin?.title ?? 'Termin'}“ öffnen`}
                onPress={() => eventId && geheZu(terminWeg(eventId))}
                pressedScale={0.99}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingLeft: Spacing.md }}
              >
                <Link2 size={18} color={colors.teal} strokeWidth={2} />
                <Type variant="body">Termin</Type>
                <Type variant="label" tone="teal" numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>
                  {termin ? `${termin.title}, ${formatDueDate(toDateStr(termin.start), today)}` : 'Öffnen'}
                </Type>
              </PressableScale>
              <PressableScale
                accessibilityLabel="Vom Termin lösen"
                onPress={() => {
                  hapticSelect();
                  setEventId(null);
                }}
                style={{ padding: Spacing.md }}
              >
                <X size={15} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            </View>
            <RowDivider />
        </Klapp>

        {/* An wem hängt das? Steht VOR „Warten auf", weil das Warten meistens
            auf genau diese Person zeigt — und weil sie auch ohne
            Warten trägt („mit Anna wegen Urlaub reden"). */}
        <DetailRow
          icon={UserRound}
          iconColor={personId ? colors.teal : colors.text3}
          label="Person"
          value={personLabel}
          valueTone={personId ? 'teal' : 'text3'}
          expanded={section === 'person'}
          onPress={() => toggleSection('person')}
        />
        <Klapp offen={section === 'person'}><Expanded>
            <View style={{ gap: Spacing.xs }}>
              <Type variant="caption" tone="text3">
                Wer hat damit zu tun? Alles zu einer Person steht danach an einem Ort.
              </Type>
              <PersonWahl selected={personId} onSelect={setPersonId} />
              {isEdit && currentPerson && <Weg label={`Alles zu ${currentPerson.name}`} onPress={() => geheZu(`/person/${currentPerson.id}`)} />}
            </View>
          </Expanded></Klapp>

        {/* „Mehr" — die selten gebrauchten Zeilen. Sichtbar sind sie
            trotzdem, SOBALD sie etwas enthalten: eine gesetzte Wiederholung
            hinter einem Aufklapper zu verstecken hieße, sie zu verlieren.
            Vorher standen hier immer sieben Zeilen, auch für die Aufgabe, die
            nichts weiter braucht als einen Titel und ein Datum. */}
        {!alleWeiteren && (
          <>
            <RowDivider />
            <PressableScale
              accessibilityLabel={mehr ? 'Weniger Felder' : 'Mehr Felder'}
              onPress={() => {
                hapticSelect();
                // „Weniger“ räumt auch das leere Fach weg, das gerade offen ist.
                if (mehr && (section === 'span' || section === 'waiting' || section === 'repeat')) setSection(null);
                setMehr((v) => !v);
              }}
              pressedScale={0.99}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md }}
            >
              <MoreHorizontal size={18} color={colors.text3} strokeWidth={2} />
              <Type variant="body" tone="text2" style={{ flex: 1 }}>{mehr ? 'Weniger' : 'Mehr'}</Type>
              <DisclosureChevron open={mehr} color={colors.text3} />
            </PressableScale>
          </>
        )}

        <Klapp offen={mehr || hatZeitraum}>
            <RowDivider />
          {/* Lebensspanne — ab wann sie auftaucht, bis wann sie Sinn hat.
              Zusammen in EINER Zeile: es sind die zwei Enden derselben Sache,
              und getrennt wären es zwei Zeilen, die fast nie beide benutzt werden. */}
          <DetailRow
            icon={Hourglass}
            iconColor={startDate || expiresOn ? colors.teal : colors.text3}
            label="Zeitraum"
            value={spanLabel}
            valueTone={startDate || expiresOn ? 'teal' : 'text3'}
            expanded={section === 'span'}
            onPress={() => toggleSection('span')}
          />
          <Klapp offen={section === 'span'}><Expanded>
              <View style={{ gap: Spacing.md }}>
                <View style={{ gap: Spacing.xs }}>
                  <Type variant="label" tone="text2">Zeig sie mir ab</Type>
                  <Type variant="caption" tone="text3">
                    Vorher liegt sie nicht im Weg — sie ist da, nur nicht jetzt.
                  </Type>
                  <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, padding: Spacing.sm }}>
                    <MiniCalendar selected={startDate} onSelect={waehleStart} />
                  </View>
                  <Klapp offen={startDate !== null}>
                    <PressableScale
                      accessibilityLabel="Startdatum entfernen"
                      onPress={() => {
                        hapticSelect();
                        setStartDate(null);
                      }}
                      style={{ alignSelf: 'center', paddingVertical: Spacing.xs }}
                    >
                      <Type variant="label" tone="text3">Startdatum entfernen</Type>
                    </PressableScale>
                  </Klapp>
                </View>

                <Seam />

                <View style={{ gap: Spacing.xs }}>
                  <Type variant="label" tone="text2">Danach ist sie gegenstandslos</Type>
                  <Type variant="caption" tone="text3">
                    Nicht überfällig, sondern erledigt durch Zeitablauf — Karten fürs
                    Konzert kauft man danach nicht mehr.
                  </Type>
                  <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, padding: Spacing.sm }}>
                    <MiniCalendar selected={expiresOn} onSelect={waehleVerfall} />
                  </View>
                  <Klapp offen={expiresOn !== null}>
                    <PressableScale
                      accessibilityLabel="Verfallsdatum entfernen"
                      onPress={() => {
                        hapticSelect();
                        setExpiresOn(null);
                      }}
                      style={{ alignSelf: 'center', paddingVertical: Spacing.xs }}
                    >
                      <Type variant="label" tone="text3">Verfallsdatum entfernen</Type>
                    </PressableScale>
                  </Klapp>
                </View>
              </View>
            </Expanded></Klapp>
        </Klapp>

        <Klapp offen={mehr || hatWarten}>
            <RowDivider />
          {/* Warten auf — die Aufgabe liegt bei jemand anderem. */}
          <DetailRow
            icon={PauseCircle}
            iconColor={waiting ? colors.teal : colors.text3}
            label="Warten auf"
            value={waitingLabelKurz}
            valueTone={waiting ? 'teal' : 'text3'}
            expanded={section === 'waiting'}
            onPress={() => toggleSection('waiting')}
          />
          <Klapp offen={section === 'waiting'}><Expanded>
              <View style={{ gap: Spacing.sm }}>
                <Type variant="caption" tone="text3">
                  Liegt bei jemand anderem: verschwindet aus „Heute" und aus dem
                  Überfällig-Stapel, bleibt aber im Projekt, in der Suche und in
                  der eigenen Ansicht. Es mahnt nichts.
                </Type>
                <PressableScale
                  accessibilityRole="switch"
                  accessibilityState={{ checked: waiting }}
                  accessibilityLabel={waiting ? 'Nicht mehr warten' : 'Auf jemanden warten'}
                  onPress={() => {
                    hapticSelect();
                    setWaiting((v) => !v);
                  }}
                  pressedScale={0.99}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs }}
                >
                  <PauseCircle size={18} color={waiting ? colors.teal : colors.text3} strokeWidth={2} />
                  <Type variant="body" style={{ flex: 1 }}>Ich warte darauf</Type>
                  <SchalterBild an={waiting} />
                </PressableScale>
                <Klapp offen={waiting}>
                  <TextInput
                    accessibilityLabel="Worauf gewartet wird"
                    value={waitingFor}
                    onChangeText={setWaitingFor}
                    placeholder="Worauf? (z. B. Angebot, Rückruf)"
                    placeholderTextColor={colors.text3}
                    style={[
                      { fontSize: T.md, color: colors.text, borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm + 2 },
                      webNoOutline,
                    ]}
                  />
                </Klapp>
              </View>
            </Expanded></Klapp>
        </Klapp>

        <Klapp offen={mehr || hatWiederholung}>
            <RowDivider />
          {/* Wiederholung */}
          <DetailRow
            icon={Repeat}
            iconColor={rrule ? colors.teal : colors.text3}
            label="Wiederholung"
            value={rrule ? rruleLabel(rrule) + (rruleUntil ? ` bis ${formatDatum(rruleUntil, today)}` : '') : 'Nie'}
            valueTone={rrule ? 'teal' : 'text3'}
            expanded={section === 'repeat'}
            onPress={() => toggleSection('repeat')}
          />
          <Klapp offen={section === 'repeat'}><Expanded>
              <WiederholungWahl
                rrule={rrule}
                until={rruleUntil}
                ab={dueDate ?? today}
                fuer="aufgabe"
                onWahl={(r, bis) => {
                  setRrule(r);
                  setRruleUntil(bis);
                }}
              />
            </Expanded></Klapp>
        </Klapp>

        <Klapp offen={mehr || flagged}>
            <RowDivider />
          {/* Flagge: direkter Schalter, kein Aufklappen nötig. */}
          <PressableScale
            accessibilityRole="switch"
            accessibilityState={{ checked: flagged }}
            accessibilityLabel={flagged ? 'Flagge entfernen' : 'Flagge setzen'}
            onPress={() => {
              hapticSelect();
              setFlagged((v) => !v);
            }}
            pressedScale={0.99}
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md }}
          >
            <Flag
              size={18}
              color={flagged ? colors.warning : colors.text3}
              fill={flagged ? colors.warning : 'transparent'}
              strokeWidth={2}
            />
            <Type variant="body" style={{ flex: 1 }}>Flagge</Type>
            <SchalterBild an={flagged} />
          </PressableScale>
        </Klapp>
      </Group>

      {/* Tags — kontextübergreifend, per Eingabe + Vorschläge. */}
      <View style={{ gap: Spacing.sm, paddingTop: Spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
          <TagIcon size={18} color={colors.text3} strokeWidth={2} />
          <TextInput
            value={tagDraft}
            onChangeText={(v) => setTagDraft(v.replace(/\s/g, ''))}
            placeholder="Tag hinzufügen"
            placeholderTextColor={colors.text3}
            autoCapitalize="none"
            returnKeyType="done"
            blurOnSubmit={false}
            onSubmitEditing={() => addTag(tagDraft)}
            accessibilityLabel="Tag hinzufügen"
            style={[{ flex: 1, fontSize: T.md, color: colors.text, paddingVertical: Spacing.xs }, webNoOutline]}
          />
        </View>
        {(tags.length > 0 || suggestions.length > 0) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
            {tags.map((t) => (
              <Chip key={t} label={`#${t} ✕`} active accessibilityLabel={`Tag ${t} entfernen`} onPress={() => setTags((prev) => prev.filter((x) => x !== t))} />
            ))}
            {suggestions.map((t) => (
              <Chip key={t} label={`#${t}`} accessibilityLabel={`Tag ${t} hinzufügen`} onPress={() => addTag(t)} />
            ))}
          </View>
        )}
      </View>

      {/* Verknüpfte Notizen — nur im Bearbeiten-Modus (neue Aufgaben haben noch keine ID). */}
      {isEdit && task && (
        <View style={{ paddingTop: Spacing.lg }}>
          <LinkedNotes taskId={task.id} onNavigate={verlassen} />
        </View>
      )}
      {isEdit && task && haushalt && (
        <View style={{ paddingTop: Spacing.lg }}>
          <Kosten fuer={{ taskId: task.id }} vorgabe={buchungAusAufgabe({ ...task, title: title.trim() || task.title, listId, personId }, today)} onNavigate={verlassen} />
        </View>
      )}

      {/* Assistent mit Live-Zugriff auf die Aufgabe (Titel, Fälligkeit, Schritte). */}
      {isEdit && task && hasAssistantKey && (
        <View style={{ paddingTop: Spacing.lg }}>
          <LinkedChats taskId={task.id} title={task.title} onNavigate={verlassen} />
        </View>
      )}
      <KeyboardDoneBar />
    </BottomSheet>
  );
}
