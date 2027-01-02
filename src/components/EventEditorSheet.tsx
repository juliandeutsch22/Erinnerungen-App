// EventEditorSheet.tsx — Termin anlegen/bearbeiten im Gerätekalender, in der
// Formsprache des Aufgaben-Editors: Titel + Notiz oben, kompakte Detail-Zeilen
// (Kalender / Beginnt / Endet), Primär-Button fest im Footer. Termine können
// sich über mehrere Tage erstrecken; Uhrzeiten über natives iOS-Rad.
import { useRouter } from 'expo-router';
import { CalendarDays, MapPin, Plus, Trash2, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { ErinnerungsZeile } from '@/components/ErinnerungsZeile';
import { EventPersonen } from '@/components/EventPersonen';
import { LinkedNotes } from '@/components/LinkedNotes';
import { MiniCalendar } from '@/components/MiniCalendar';
import { DocumentStrip } from '@/components/DocumentStrip';
import { documentsAvailable } from '@/lib/documents';
import { PhotoStrip } from '@/components/PhotoStrip';
import { SchalterBild } from '@/components/Schalter';
import { PressableScale } from '@/components/PressableScale';
import { Expanded, Group, RowDivider } from '@/components/SheetParts';
import { TaskCheck } from '@/components/TaskCheck';
import { TimeField } from '@/components/TimeField';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { LinkedChats } from '@/components/LinkedChats';
import { useStrich } from '@/components/DurchStrich';
import { Klapp, Zeile } from '@/components/Zeile';
import { useCreateEvent, useDeleteEvent, useUpdateEvent } from '@/data/calendarQueries';
import { buildEventContext } from '@/lib/assistant';
import { useSettings } from '@/theme/settings.store';
import { DEFAULT_LIST_ID } from '@/data/ListRepository';
import { useCompleteTask, useCreateTask, useReopenTask, useTasks, useUpdateTask } from '@/data/queries';
import { beginnSetzen, endtagSetzen, endzeitSetzen, type Zeitspanne } from '@/lib/calendarLogic';
import { useEntwurf } from '@/lib/verlassen';
import { addDays, formatDueDate, parseDateStr, toDateStr } from '@/lib/dates';
import type { DeviceCalendar, DeviceEvent } from '@/lib/deviceCalendar';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { passtZu, type Vorlauf, vorgabeFuer, zeitpunkt } from '@/lib/terminErinnerung';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { rememberUndo } from '@/lib/undo';
import { useToday } from '@/lib/useToday';

function hm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function timeToDate(day: string, time: string): Date {
  const d = parseDateStr(day);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Beginn, wie er gesichert würde. */
const beginnVon = (tag: string, zeit: string, ganztags: boolean) => timeToDate(tag, ganztags ? '00:00' : VALID_TIME.test(zeit) ? zeit : '09:00');

const VALID_TIME = /^\d{2}:\d{2}$/;
type WhenRow = 'start' | 'end';

export function EventEditorSheet({
  event,
  defaultDate,
  defaultTitle,
  defaultTime,
  defaultPersonIds,
  taskId,
  calendars,
  onClose,
  onSaved,
}: {
  /** null = neuer Termin. */
  event: DeviceEvent | null;
  defaultDate: string;
  /** Starttitel für einen NEUEN Termin — siehe TaskEditorSheet. */
  defaultTitle?: string;
  /** Beginn eines neuen Termins, „HH:MM“. */
  defaultTime?: string;
  defaultPersonIds?: string[];
  /** Diese Aufgabe hängt danach am neuen Termin. */
  taskId?: string;
  calendars: DeviceCalendar[];
  onClose: () => void;
  /** Es wurde wirklich etwas angelegt/gesichert. */
  onSaved?: () => void;
}) {
  const colors = useColors();
  const ton = useListenTon();
  const today = useToday();
  const [jetzt] = useState(() => Date.now());
  const createEvent = useCreateEvent();
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();

  const writable = useMemo(() => calendars.filter((c) => c.allowsModifications), [calendars]);
  const isEdit = event !== null;
  const hasAssistantKey = useSettings((s) => s.geminiApiKey.length > 0);

  // Ende ganztägiger Termine wird exklusiv gespeichert (00:00 Folgetag) →
  // für die Anzeige einen Tag zurück, damit „bis" den letzten echten Tag zeigt.
  const initialEndDay = event
    ? event.allDay
      ? toDateStr(new Date(event.end.getTime() - 1))
      : toDateStr(event.end)
    : defaultDate;

  const [title, setTitle] = useState(event?.title ?? defaultTitle ?? '');
  const [ort, setOrt] = useState(event?.location ?? '');
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [calendarId, setCalendarId] = useState(event?.calendarId ?? writable[0]?.id ?? '');
  const [spanne, setSpanne] = useState<Zeitspanne>(() => {
    const s = {
      startDay: event ? toDateStr(event.start) : defaultDate,
      endDay: initialEndDay,
      startTime: event && !event.allDay ? hm(event.start) : '09:00',
      endTime: event && !event.allDay ? hm(event.end) : '10:00',
    };
    return defaultTime && !event ? beginnSetzen(s, { startTime: defaultTime }, false) : s;
  });
  const { startDay, endDay, startTime, endTime } = spanne;
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Personen für einen NEUEN Termin: es gibt noch keine Event-ID, an der die
  // Verknüpfung hängen könnte — die Auswahl wartet hier, bis der Termin steht.
  const [neuePersonen, setNeuePersonen] = useState<string[]>(defaultPersonIds ?? []);
  /** Angefangene Aufgabe zum Termin — „Sichern“ nimmt sie mit. */
  const [aufgabe, setAufgabe] = useState('');
  const createTask = useCreateTask();
  const router = useRouter();
  const [section, setSection] = useState<'calendar' | 'erinnerung' | WhenRow | null>(isEdit ? null : 'start');

  const currentCalendar = calendars.find((c) => c.id === calendarId);
  // Feiertage, abonnierte Kalender: iOS lässt dort nichts ändern.
  const nurLesen = isEdit && (event.gaeste === true || event.unklar === true || (currentCalendar !== undefined && !currentCalendar.allowsModifications));
  const dort = currentCalendar?.sourceName === 'Google' ? 'bei Google' : 'am iPhone';
  const canSave = title.trim().length > 0 && calendarId.length > 0 && !nurLesen;
  const multiDay = endDay !== startDay;

  // `undefined` = es gilt die Vorgabe, auch wenn sie sich später ändert.
  const meldewahl = useSettings();
  const [erinnerung, setErinnerung] = useState<Vorlauf | undefined>(() => (event ? meldewahl.terminErinnerungen[event.id] : undefined));
  const erinnerbar = { id: event?.id ?? '', calendarId, allDay, klingeltSelbst: event?.klingeltSelbst };
  const vorgabe = vorgabeFuer(erinnerbar, meldewahl);
  const eigene = erinnerung !== undefined && passtZu(erinnerung, allDay) ? erinnerung : undefined;
  const gilt = eigene === undefined ? vorgabe : eigene;
  const waehleErinnerung = (v: Vorlauf) => {
    const neu = v === vorgabe ? undefined : v;
    setErinnerung(neu);
    // Wo es nichts zu sichern gibt, gilt der Tipp sofort.
    if (nurLesen) meldewahl.setTerminErinnerung(event.id, neu);
  };
  const klingeltUm = zeitpunkt({ allDay, start: beginnVon(startDay, startTime, allDay) }, gilt);
  const erinnerungHinweis = [
    klingeltUm && klingeltUm.getTime() <= jetzt && (allDay ? endDay >= today : beginnVon(startDay, startTime, false).getTime() > jetzt) ? 'Dieser Zeitpunkt ist schon vorbei — Stoa meldet sich hier nicht mehr.' : null,
    event?.klingeltSelbst ? 'Im iPhone-Kalender hat dieser Termin schon einen Hinweis. Wählst du hier etwas, meldet sich Stoa zusätzlich.' : null,
    event?.recurring ? 'Gilt für jedes Mal dieser Serie.' : null,
  ].filter(Boolean).join(' ');

  const toggleSection = (s: 'calendar' | 'erinnerung' | WhenRow) => {
    hapticSelect();
    setSection((cur) => (cur === s ? null : s));
  };

  const startLabel = allDay
    ? formatDueDate(startDay, today)
    : `${formatDueDate(startDay, today)}, ${startTime}`;
  const endLabel = allDay
    ? formatDueDate(endDay, today)
    : `${formatDueDate(endDay, today)}, ${endTime}`;

  const entwurf = useEntwurf([title.trim(), ort.trim(), notes.trim(), spanne, allDay, neuePersonen, aufgabe.trim(), nurLesen ? null : (eigene === undefined ? 'vorgabe' : eigene)]);

  const sichern = () => {
    if (!canSave) return;
    let start: Date;
    let end: Date;
    if (allDay) {
      start = timeToDate(startDay, '00:00');
      // Ende exklusiv: der Tag NACH dem letzten ganztägigen Tag.
      end = timeToDate(addDays(endDay, 1), '00:00');
    } else {
      const s = VALID_TIME.test(startTime) ? startTime : '09:00';
      const e = VALID_TIME.test(endTime) ? endTime : '10:00';
      start = timeToDate(startDay, s);
      end = timeToDate(endDay, e);
      // Gleicher Tag + Ende ≤ Beginn → mindestens eine Stunde.
      if (end.getTime() <= start.getTime()) end = new Date(start.getTime() + 60 * 60 * 1000);
    }
    const draft = {
      title: title.trim(),
      notes: notes.trim() ? notes.trim() : null,
      // Leerer Text = kein Ort. Der Unterschied zählt beim Bearbeiten: so
      // lässt sich ein Ort auch wieder entfernen, nicht nur setzen.
      location: ort.trim() ? ort.trim() : null,
      allDay,
      start,
      end,
    };
    if (isEdit) {
      meldewahl.setTerminErinnerung(event.id, eigene);
      updateEvent.mutate({ event, draft });
    }
    else {
      hapticSuccess();
      // Die gewählten Personen gehen MIT in die Mutation. Bis v1.78.1 hingen
      // sie an einem `onSuccess`, das `mutate()` mitbekam — und das läuft
      // nicht mehr, sobald sich dieses Sheet geschlossen hat, was direkt
      // darunter passiert. Die Auswahl war damit still verloren. Siehe
      // `useCreateEvent`.
      createEvent.mutate({ calendarId, draft, personIds: neuePersonen, erinnerung: eigene, taskId });
    }
    sichereAufgabe();
    onSaved?.();
  };
  /** Die angefangene Aufgabe hängt sich auch an einen Termin, der selbst nur zu lesen ist. */
  const sichereAufgabe = () => {
    if (isEdit && aufgabe.trim()) createTask.mutate({ listId: DEFAULT_LIST_ID, title: aufgabe.trim(), eventId: event.id, dueDate: startDay });
  };
  const save = () => {
    if (!canSave) return;
    sichern();
    onClose();
  };
  const schliessen = () => {
    if (canSave) entwurf.verworfen(isEdit ? 'Änderungen verworfen' : 'Termin verworfen', sichern);
    else if (nurLesen && aufgabe.trim()) entwurf.verworfen('Aufgabe verworfen', sichereAufgabe);
    onClose();
  };
  /** Einer Verknüpfung folgen: Getipptes wird vorher gesichert. */
  const verlassen = () => {
    if (canSave && entwurf.geaendert) sichern();
    else if (nurLesen) sichereAufgabe();
    onClose();
  };

  const footer = (
    <View>
      <GlassButton accessibilityLabel={isEdit ? 'Termin sichern' : 'Termin anlegen'} onPress={save} disabled={!canSave}>
        <Type variant="label" tone="auf">{isEdit ? 'Sichern' : 'Termin anlegen'}</Type>
      </GlassButton>
      {isEdit && !nurLesen && (
        <PressableScale
          accessibilityLabel={confirmDelete ? 'Wirklich löschen' : 'Termin löschen'}
          onPress={() => {
            if (!confirmDelete) {
              setConfirmDelete(true);
              return;
            }
            deleteEvent.mutate(event);
            onClose();
          }}
          style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, marginTop: Spacing.xs }}
        >
          <Trash2 size={15} color={confirmDelete ? colors.danger : colors.text3} strokeWidth={2} />
          <Type variant="label" tone={confirmDelete ? 'danger' : 'text3'}>
            {confirmDelete ? 'Wirklich löschen? Tippe erneut.' : 'Löschen'}
          </Type>
        </PressableScale>
      )}
    </View>
  );

  return (
    <BottomSheet visible title={nurLesen ? 'Termin' : isEdit ? 'Termin bearbeiten' : 'Neuer Termin'} onClose={schliessen} footer={nurLesen ? undefined : footer}>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Titel des Termins"
        placeholderTextColor={colors.text3}
        autoFocus={!isEdit}
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Termin-Titel"
        style={[
          { fontSize: T.xl, fontWeight: '500', color: colors.text, paddingVertical: Spacing.sm },
          webNoOutline,
        ]}
      />
      {/* Ort — direkt unter dem Titel, nicht unten bei den Details: „was" und
          „wo" gehören zusammen, die Notiz ist der Anhang. Ein freier Text,
          keine Adress-Suche: „Küche", „Zoom", „bei Oma" sind genauso gute
          Orte, und ein Feld, das eine gefundene Adresse verlangt, lehnt die
          Hälfte davon ab. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
        <MapPin size={15} color={ort.trim() ? colors.teal : colors.text3} strokeWidth={2} />
        <TextInput
          value={ort}
          onChangeText={setOrt}
          placeholder="Ort"
          placeholderTextColor={colors.text3}
          returnKeyType="done"
          accessibilityLabel="Ort des Termins"
          style={[
            { flex: 1, fontSize: T.md, color: colors.text2, paddingVertical: Spacing.sm },
            webNoOutline,
          ]}
        />
        {/* Ein Ort, den man nicht ansteuern kann, ist Zierde. Die Karten-App
            entscheidet selbst, ob sie mit „Küche" etwas anfangen kann — wir
            versuchen es gar nicht erst zu beurteilen. */}
        {ort.trim().length > 0 && (
          <PressableScale
            accessibilityLabel={`${ort.trim()} in Karten öffnen`}
            onPress={() => {
              hapticSelect();
              void Linking.openURL(`http://maps.apple.com/?q=${encodeURIComponent(ort.trim())}`);
            }}
            style={{ paddingVertical: Spacing.xs, paddingHorizontal: Spacing.sm }}
          >
            <Type variant="label" tone="teal">Karte</Type>
          </PressableScale>
        )}
      </View>

      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Notiz"
        placeholderTextColor={colors.text3}
        multiline
        accessibilityLabel="Termin-Notiz"
        style={[
          { fontSize: T.md, color: colors.text2, paddingVertical: Spacing.sm, marginBottom: Spacing.sm, minHeight: 36 },
          webNoOutline,
        ]}
      />

      {nurLesen && (
        <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.sm }}>
          {event.gaeste
            ? `Ein Termin mit Gästen lässt sich nur ${dort} ändern, denn dabei können Mails an sie gehen. Personen, Aufgaben und Notizen kannst du trotzdem anhängen.`
            : event.unklar
            ? `An diesem Termin versteht Stoa nicht alles. Damit nichts verloren geht, änderst du ihn ${dort}. Personen, Aufgaben und Notizen kannst du trotzdem anhängen.`
            : `„${currentCalendar?.title}“ lässt sich nur lesen. Personen, Aufgaben und Notizen kannst du trotzdem anhängen.`}
        </Type>
      )}
      {event?.recurring && !nurLesen && (
        <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.sm }}>
          {Platform.OS === 'web'
            ? `Serientermin — geändert oder gelöscht wird nur dieses eine Mal. Die ganze Serie änderst du ${dort}.`
            : 'Serientermin — Änderungen können die ganze Serie betreffen.'}
        </Type>
      )}

      {/* Gruppierte Detail-Zeilen — Kalender / Ganztägig / Beginnt / Endet. */}
      <Group>
        {!isEdit && writable.length > 1 && (
          <>
            <PressableScale
              accessibilityLabel={`Kalender: ${currentCalendar?.title ?? '—'}`}
              onPress={() => toggleSection('calendar')}
              pressedScale={0.99}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md }}
            >
              <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: ton(currentCalendar?.color ?? colors.teal) }} />
              <Type variant="body" style={{ flex: 1 }}>Kalender</Type>
              <Type variant="label" tone="text2" numberOfLines={1} style={{ maxWidth: 170 }}>{currentCalendar?.title ?? '—'}</Type>
              <DisclosureChevron open={section === 'calendar'} color={colors.text3} />
            </PressableScale>
            <Klapp offen={section === 'calendar'}><Expanded>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                  {writable.map((c) => (
                    <Chip key={c.id} label={c.title} active={calendarId === c.id} onPress={() => setCalendarId(c.id)} />
                  ))}
                </View>
              </Expanded></Klapp>
            <RowDivider />
          </>
        )}

        {/* Ganztägig-Schalter */}
        <PressableScale
          accessibilityRole="switch"
          accessibilityState={{ checked: allDay }}
          accessibilityLabel={allDay ? 'Ganztägig aus' : 'Ganztägig an'}
          onPress={() => {
            hapticSelect();
            setAllDay((v) => !v);
          }}
          pressedScale={0.99}
          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md }}
        >
          <CalendarDays size={18} color={colors.teal} strokeWidth={2} />
          <Type variant="body" style={{ flex: 1 }}>Ganztägig</Type>
          <SchalterBild an={allDay} />
        </PressableScale>
        <RowDivider />

        {/* Beginnt */}
        <WhenRowView
          label="Beginnt"
          value={startLabel}
          expanded={section === 'start'}
          onPress={() => toggleSection('start')}
          day={startDay}
          onSelectDay={(d) => setSpanne((s) => beginnSetzen(s, { startDay: d }, allDay))}
          allDay={allDay}
          time={startTime}
          onChangeTime={(t) => VALID_TIME.test(t) && setSpanne((s) => beginnSetzen(s, { startTime: t }, allDay))}
          today={today}
        />
        <RowDivider />

        {/* Endet */}
        <WhenRowView
          label="Endet"
          value={endLabel}
          expanded={section === 'end'}
          onPress={() => toggleSection('end')}
          day={endDay}
          onSelectDay={(d) => setSpanne((s) => endtagSetzen(s, d, allDay))}
          allDay={allDay}
          time={endTime}
          onChangeTime={(t) => VALID_TIME.test(t) && setSpanne((s) => endzeitSetzen(s, t))}
          today={today}
          minDay={startDay}
        />
        <RowDivider />
        <ErinnerungsZeile wert={gilt} ganztags={allDay} onWahl={waehleErinnerung} offen={section === 'erinnerung'} onOeffnen={() => toggleSection('erinnerung')} hinweis={erinnerungHinweis} statt={event?.klingeltSelbst ? 'Vom iPhone' : undefined} />
      </Group>

      <Klapp offen={multiDay}>
        <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>
          {endDay === addDays(startDay, 1) && !allDay && endTime <= startTime ? 'Geht über Nacht.' : 'Erstreckt sich über mehrere Tage.'}
        </Type>
      </Klapp>

      {/* Aufgaben zum Termin — macht den Termin zum kleinen Projekt
          (Vorbereiten, Mitbringen …). Erst für gespeicherte Termine. */}
      {/* Wer ist dabei — seit v1.75.0 AUCH beim Anlegen. Steht VOR den
          Aufgaben: wer dabei ist, gehört zum Termin selbst; die Aufgaben sind
          schon die Vorbereitung darauf. */}
      <View style={{ marginTop: Spacing.md }}>
        <Hairline />
        <View style={{ marginTop: Spacing.md }}>
          {isEdit && event ? (
            <EventPersonen eventId={event.id} />
          ) : (
            <EventPersonen gewaehlt={neuePersonen} onGewaehlt={setNeuePersonen} />
          )}
        </View>
      </View>

      {isEdit && event && (
        <View style={{ marginTop: Spacing.md }}>
          <Hairline />
          <View style={{ marginTop: Spacing.md }}>
            <EventTasks
              eventId={event.id}
              eventDay={startDay}
              draft={aufgabe}
              setDraft={setAufgabe}
              onOpen={(id) => {
                verlassen();
                router.push(`/aufgabe/${id}`);
              }}
            />
          </View>
        </View>
      )}

      {/* Assistent: Chats mit eingefrorenem Termin-Kontext (Ort, Daten). */}
      {isEdit && event && hasAssistantKey && (
        <View style={{ marginTop: Spacing.md }}>
          <Hairline />
          <View style={{ marginTop: Spacing.md }}>
            <LinkedChats
              eventId={event.id}
              title={event.title}
              context={buildEventContext(event)}
              onNavigate={verlassen}
            />
          </View>
        </View>
      )}

      {/* Verknüpfte Notizen — erst für gespeicherte Termine (brauchen eine Event-ID). */}
      {isEdit && event && (
        <View style={{ marginTop: Spacing.md }}>
          <Hairline />
          <View style={{ marginTop: Spacing.md }}>
            <LinkedNotes eventId={event.id} onNavigate={verlassen} />
          </View>
        </View>
      )}

      {/* Dokumente: Tickets, Buchungen, PDFs — erst für gespeicherte Termine,
          nur wo der Datei-Picker existiert (sonst bliebe eine leere Hairline). */}
      {isEdit && event && documentsAvailable && (
        <View style={{ marginTop: Spacing.md }}>
          <Hairline />
          <View style={{ marginTop: Spacing.md }}>
            <DocumentStrip eventId={event.id} />
          </View>
        </View>
      )}

      {/* Fotos: erst für gespeicherte Termine (brauchen eine Event-ID). */}
      {isEdit && event && (
        <View style={{ marginTop: Spacing.md }}>
          <Hairline />
          <View style={{ marginTop: Spacing.md }}>
            {/* Der Ausgleich ist genau das Padding, das `BottomSheet` innen
                setzt — die Kacheln rutschen dadurch unter die Sheet-Kante
                statt vor ihr abzubrechen. Die gerundeten Ecken stören dabei
                nicht: die Reihe sitzt in der Mitte, nicht an den Enden. */}
            <PhotoStrip eventId={event.id} randAusgleich={Spacing.lg} />
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

/** Aufgaben, die an diesen Termin gehängt sind: abhaken, lösen, direkt anlegen.
 *  Bewusst inline (kein zweites Sheet über dem Sheet) — nur Eingabe + Buttons. */
function EventTasks({
  eventId,
  eventDay,
  draft,
  setDraft,
  onOpen,
}: {
  eventId: string;
  eventDay: string;
  draft: string;
  setDraft: (t: string) => void;
  onOpen: (taskId: string) => void;
}) {
  const colors = useColors();
  const { data: tasks } = useTasks();
  const createTask = useCreateTask();
  const completeTask = useCompleteTask();
  const reopenTask = useReopenTask();
  const updateTask = useUpdateTask();

  const linked = useMemo(
    () =>
      (tasks ?? [])
        .filter((t) => t.eventId === eventId)
        .sort((a, b) => (a.completedAt ? 1 : 0) - (b.completedAt ? 1 : 0) || a.sort - b.sort),
    [tasks, eventId],
  );

  const strich = useStrich();
  const add = () => {
    const title = draft.trim();
    if (!title) return;
    hapticSuccess();
    // Auf den Termintag datiert, ohne Uhrzeit — erscheint dort im Tagesplan.
    createTask.mutate({ listId: DEFAULT_LIST_ID, title, eventId, dueDate: eventDay });
    setDraft('');
  };

  return (
    <View style={{ gap: Spacing.xs }}>
      <Type variant="eyebrow" tone="text3">Aufgaben</Type>
      {linked.map((t) => {
        const done = t.completedAt !== null;
        return (
          <Zeile key={t.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 2 }}>
              <TaskCheck
                checked={done}
                accessibilityLabel={done ? `${t.title} wieder öffnen` : `${t.title} erledigen`}
                onToggle={(next) => (next ? completeTask.mutate(t) : reopenTask.mutate(t.id))}
              />
              <PressableScale accessibilityLabel={`Aufgabe „${t.title}" öffnen`} onPress={() => onOpen(t.id)} pressedScale={0.99} style={{ flex: 1, paddingVertical: Spacing.xs }}>
                <Type
                  variant="body"
                  numberOfLines={2}
                  style={strich(done)}
                >
                  {t.title}
                </Type>
              </PressableScale>
              <PressableScale
                accessibilityLabel={`„${t.title}" vom Termin lösen`}
                onPress={() => {
                  hapticSelect();
                  updateTask.mutate({ id: t.id, patch: { eventId: null } });
                  rememberUndo(`„${t.title}“ vom Termin gelöst`, () => updateTask.mutate({ id: t.id, patch: { eventId } }));
                }}
                style={{ padding: Spacing.xs }}
              >
                <X size={15} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            </View>
          </Zeile>
        );
      })}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
        <View style={{ width: 22, alignItems: 'center' }}>
          <Plus size={18} color={colors.teal} strokeWidth={2.2} />
        </View>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Aufgabe zum Termin"
          placeholderTextColor={colors.text3}
          returnKeyType="done"
          blurOnSubmit={false}
          onSubmitEditing={add}
          accessibilityLabel="Aufgabe zum Termin hinzufügen"
          style={[{ flex: 1, fontSize: T.md, color: colors.text, paddingVertical: Spacing.xs }, webNoOutline]}
        />
        {draft.trim().length > 0 && (
          <PressableScale accessibilityLabel="Aufgabe übernehmen" onPress={add} style={{ padding: Spacing.xs }}>
            <Type variant="label" tone="teal">Hinzufügen</Type>
          </PressableScale>
        )}
      </View>
    </View>
  );
}

function WhenRowView({
  label,
  value,
  expanded,
  onPress,
  day,
  onSelectDay,
  allDay,
  time,
  onChangeTime,
  today,
  minDay,
}: {
  label: string;
  value: string;
  expanded: boolean;
  onPress: () => void;
  day: string;
  onSelectDay: (d: string) => void;
  allDay: boolean;
  time: string;
  onChangeTime: (t: string) => void;
  today: string;
  minDay?: string;
}) {
  const colors = useColors();
  return (
    <>
      <PressableScale
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded }}
        onPress={onPress}
        pressedScale={0.99}
        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md }}
      >
        <View style={{ width: 18 }} />
        <Type variant="body" style={{ flex: 1 }}>{label}</Type>
        <Type variant="label" tone="teal" numberOfLines={1} style={{ maxWidth: 190 }}>{value}</Type>
        <DisclosureChevron open={expanded} color={colors.text3} />
      </PressableScale>
      <Klapp offen={expanded}><Expanded>
          <View style={{ gap: Spacing.md }}>
            <Klapp offen={!allDay}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Type variant="caption" tone="text3">Uhrzeit</Type>
                <TimeField value={time} onChange={onChangeTime} accessibilityLabel={`${label} Uhrzeit wählen`} />
              </View>
            </Klapp>
            <View style={{ borderRadius: R.lg, borderWidth: 1, borderColor: colors.chipBorder, backgroundColor: colors.bg2, padding: Spacing.sm }}>
              <MiniCalendar
                selected={day}
                onSelect={onSelectDay}
                minDate={minDay}
              />
            </View>
          </View>
        </Expanded></Klapp>
    </>
  );
}

function Hairline() {
  const colors = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}
