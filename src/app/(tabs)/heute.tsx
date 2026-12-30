// heute.tsx — Startscreen (Fahrplan §4): Datum-Eyebrow + Begrüßung mit Tages-
// Bilanz; darunter überfällig → heute mit Uhrzeit → heute ohne
// Uhrzeit auf EINER Glass-Fläche mit Seams, plus dünne Fortschrittslinie und
// einklappbare „Erledigt heute"-Sektion. Abhaken = Teal-Puls + Haptik.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CalendarCheck, CalendarDays, Mic, Settings, Sparkles, Sun } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { DisclosureChevron } from '@/components/DisclosureChevron';
import { EventEditorSheet } from '@/components/EventEditorSheet';
import { NeuKnopf } from '@/components/NeuKnopf';
import { useZeileDraft } from '@/lib/zeileDraft';
import { GeburtstagZeile } from '@/components/GeburtstagZeile';
import { EventRow } from '@/components/EventRow';
import { GlassPanel } from '@/components/GlassPanel';
import { Nachschub } from '@/components/Nachschub';
import { JournalCard } from '@/components/JournalCard';
import { keyboardDoneProps } from '@/components/KeyboardDone';
import { PressableScale } from '@/components/PressableScale';
import { ProgressLine } from '@/components/ProgressLine';
import { PulseDot } from '@/components/PulseDot';
import { QuickAdd } from '@/components/QuickAdd';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState, LoadingState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { Angehaengt } from '@/components/Angehaengt';
import { TaskRow } from '@/components/TaskRow';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { WelcomeCard } from '@/components/WelcomeCard';
import { BottomSheet } from '@/components/BottomSheet';
import { GlassButton } from '@/components/GlassButton';
import { QuickVoiceSheet } from '@/components/QuickVoiceSheet';
import { Klapp, Zeile } from '@/components/Zeile';
import { useDeviceCalendars, useDeviceEvents } from '@/data/calendarQueries';
import { useJournal } from '@/data/journalQueries';
import { usePhotoCounts } from '@/data/photoQueries';
import { useAdoptOverdue, useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { bucketEventsByDay } from '@/lib/calendarLogic';
import { buildDayTimeline, nowMarkerIndex } from '@/lib/dayTimeline';
import { addDays, formatDayHeading, toDateStr } from '@/lib/dates';
import { anyRunning, useAssistantRuns } from '@/lib/assistantRun';
import { weekReviewDue } from '@/lib/verwalter';
import { type DeviceEvent, hasCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { anTerminen, groupToday, groupUpcomingDays, isOpen } from '@/lib/taskLogic';
import { dictationAvailable } from '@/lib/dictation';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { useNachschub } from '@/lib/nachschub';
import { type Geburtstag, geburtstageAm } from '@/lib/geburtstage';
import { usePeople } from '@/data/personQueries';
import { useFeiertag } from '@/lib/useFeiertag';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useSettings } from '@/theme/settings.store';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { useNow, useToday } from '@/lib/useToday';

export default function HeuteScreen() {
  const colors = useColors();
  const router = useRouter();
  const { data: tasks, isLoading } = useTasks();
  const { data: lists } = useLists();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const adoptOverdue = useAdoptOverdue();
  const apiKey = useSettings((s) => s.geminiApiKey);

  // Sprach-Schnellzugriff: ein Sheet, das sofort zuhört und das Gesagte ohne
  // Senden-Knopf an den Assistenten gibt (kein Chat wird angelegt).
  const [voiceOpen, setVoiceOpen] = useState(false);
  const openVoice = () => {
    hapticSuccess();
    setVoiceOpen(true);
  };

  // undefined = Editor zu, null = neue Aufgabe, Task = bearbeiten.
  const [editorTask, setEditorTask] = useState<Task | null | undefined>(undefined);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);
  const [editorEvent, setEditorEvent] = useState<DeviceEvent | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set());

  // Termine erscheinen nur, wenn der Kalender-Zugriff schon gewährt wurde —
  // der Permission-Prompt selbst gehört in den Kalender-Tab.
  const [calGranted, setCalGranted] = useState(kalenderOhneFrage);
  useEffect(() => {
    void hasCalendarPermission().then(setCalGranted);
  }, []);

  // Web: Eine Mitteilungs-Aktion öffnet `/heute?mitteilung=…`. Ausgeführt ist
  // sie da schon; bliebe die Adresse stehen, geschähe es bei jedem Neuladen neu.
  const { mitteilung } = useLocalSearchParams<{ mitteilung?: string }>();
  useEffect(() => {
    if (!mitteilung) return undefined;
    // Einen Takt warten: beim Kaltstart steht der Navigator hier noch nicht.
    const t = setTimeout(() => router.setParams({ mitteilung: undefined, task: undefined }), 0);
    return () => clearTimeout(t);
  }, [mitteilung, router]);

  const today = useToday();
  // Laeuft irgendwo eine Assistenten-Anfrage? (lib/assistantRun.ts)
  const laeuft = useAssistantRuns((s2) => anyRunning(s2.runs));
  // Ausrichtung des Tages (der Bogen) — ein Satz, im Settings-Store je Datum.
  const intention = useSettings((st) => st.dayIntentions[today]);
  const setDayIntention = useSettings((st) => st.setDayIntention);
  const [intentionSheet, setIntentionSheet] = useState(false);

  // „+" — der ausführliche Weg ERBT, was schon in der EINEN Zeile steht.
  // Vorher war der halbe Satz beim Tippen aufs Plus einfach weg, und die
  // beiden Wege standen als Konkurrenten nebeneinander. Geleert wird die
  // Zeile erst, wenn der Editor wirklich etwas angelegt hat — wer abbricht,
  // findet seinen Entwurf unten wieder.
  const zeileLeeren = useZeileDraft((s) => s.leeren);
  const [neuTitel, setNeuTitel] = useState('');
  const oeffneAufgabe = () => {
    setNeuTitel(useZeileDraft.getState().text.trim());
    setEditorTask(null);
  };
  const [intentionDraft, setIntentionDraft] = useState('');
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);

  // Termine (heute + nächste 6 Tage) aus dem Gerätekalender.
  const horizon = addDays(today, 6);
  const { data: calendars } = useDeviceCalendars(calGranted);
  const { data: events } = useDeviceEvents(today, horizon, calGranted);
  const photoCounts = usePhotoCounts();
  const calendarById = useMemo(() => new Map((calendars ?? []).map((c) => [c.id, c])), [calendars]);
  const eventsByDay = useMemo(() => bucketEventsByDay(events ?? [], today, horizon), [events, today, horizon]);
  const todayEvents = eventsByDay.get(today) ?? [];
  const { data: people } = usePeople();
  const geburtstage = useMemo(() => {
    const m = new Map<string, Geburtstag[]>();
    for (let i = 0; i <= 6; i += 1) {
      const tag = addDays(today, i);
      const g = geburtstageAm(people ?? [], tag, (eventsByDay.get(tag) ?? []).map((e) => e.title));
      if (g.length > 0) m.set(tag, g);
    }
    return m;
  }, [people, today, eventsByDay]);
  const heuteGeburtstag = geburtstage.get(today) ?? [];

  // An heutige Termine gehängte Aufgaben: sie erscheinen eingerückt UNTER ihrem
  // Termin (der Termin wird zum kleinen Projekt) — und darum aus allen anderen
  // Sektionen herausgehalten, damit nichts doppelt auftaucht.
  const todayEventIds = useMemo(() => new Set(todayEvents.map((e) => e.id)), [todayEvents]);
  const attachedByEvent = useMemo(() => anTerminen(tasks ?? [], todayEventIds, today), [tasks, todayEventIds, today]);
  const attachedIds = useMemo(
    () => new Set([...attachedByEvent.values()].flat().map((t) => t.id)),
    [attachedByEvent],
  );
  const freeTasks = useMemo(() => (tasks ?? []).filter((t) => !attachedIds.has(t.id)), [tasks, attachedIds]);

  const groups = useMemo(() => groupToday(freeTasks, today), [freeTasks, today]);
  // Auch was unter einem Termin steht, ist zu tun — die Bilanz zählt es mit.
  const anTermin = useMemo(() => [...attachedByEvent.values()].flat(), [attachedByEvent]);
  const open =
    groups.overdue.length + groups.timed.length + groups.untimed.length + groups.evening.length + anTermin.filter(isOpen).length;

  // Heute Erledigtes (lokales Datum!) — neueste zuerst, für Bilanz + Sektion.
  const doneToday = useMemo(
    () =>
      freeTasks
        .filter((t) => t.completedAt !== null && toDateStr(new Date(t.completedAt)) === today)
        .sort((a, b) => (a.completedAt! < b.completedAt! ? 1 : -1)),
    [freeTasks, today],
  );
  const doneCount = doneToday.length + anTermin.filter((t) => !isOpen(t)).length;
  const dayTotal = open + doneCount;
  const allDone = dayTotal > 0 && open === 0;

  // Wochenvorschau: die nächsten 6 Tage — Erinnerungen + Termine vereint,
  // nur Tage, an denen etwas ansteht.
  const upcoming = useMemo(() => {
    const taskGroups = new Map(groupUpcomingDays(freeTasks, today).map((g) => [g.date, g.tasks]));
    const dates = new Set<string>(taskGroups.keys());
    for (const d of eventsByDay.keys()) {
      if (d > today) dates.add(d);
    }
    for (const d of geburtstage.keys()) {
      if (d > today) dates.add(d);
    }
    return [...dates].sort().map((date) => ({
      date,
      tasks: taskGroups.get(date) ?? [],
      events: eventsByDay.get(date) ?? [],
      geburtstage: geburtstage.get(date) ?? [],
    }));
  }, [freeTasks, today, eventsByDay, geburtstage]);

  // Abendbetrachtung: ab 18 Uhr — oder früher, wenn heute schon etwas steht.
  // Die Karte liegt am Seitenende — beim Fokussieren muss sie über die
  // Tastatur gescrollt werden (Insets kommen von automaticallyAdjustKeyboardInsets).
  const scrollHandle = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
  const { data: journalEntries } = useJournal();
  const hasTodayJournal = useMemo(
    () => (journalEntries ?? []).some((e) => e.date === today && e.text.trim().length > 0),
    [journalEntries, today],
  );

  const now = useNow();
  const hour = now.getHours();
  const greeting = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend';
  const feiertag = useFeiertag();
  const mitFeiertag = (text: string, tag: string) => (feiertag(tag) ? `${text} · ${feiertag(tag)}` : text);
  const dateLine = mitFeiertag(now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }), today);

  // Tagesplan: Termine (mit Uhrzeit) + Aufgaben (mit Uhrzeit) verschmelzen zu
  // EINEM chronologischen Ablauf mit „Jetzt"-Marker. Ganztägige Termine haben
  // keinen Slot und stehen als eigene Zeile über der Timeline.
  const nowMin = hour * 60 + now.getMinutes();
  const nowLabel = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const allDayEvents = useMemo(() => todayEvents.filter((e) => e.allDay), [todayEvents]);
  const timeline = useMemo(
    () => buildDayTimeline(todayEvents, groups.timed, today),
    [todayEvents, groups.timed, today],
  );
  const nowIdx = nowMarkerIndex(timeline, nowMin);

  // Ruhige Tages-Bilanz unter der Begrüßung (inkl. Termine).
  const eventSuffix =
    todayEvents.length > 0 ? ` · ${todayEvents.length} ${todayEvents.length === 1 ? 'Termin' : 'Termine'}` : '';
  const summary =
    (dayTotal === 0
      ? todayEvents.length > 0
        ? 'Keine Aufgaben'
        : 'Nichts geplant für heute.'
      : allDone
        ? 'Alles für heute erledigt.'
        : `${open} offen${doneCount > 0 ? ` · ${doneCount} erledigt` : ''}`) + eventSuffix;

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  const adoptAll = () => {
    hapticSuccess();
    adoptOverdue.mutate(tasks ?? []);
  };

  const renderRows = (items: Task[]) =>
    items.map((t) => (
      <TaskRow
        key={t.id}
        task={t}
        today={today}
        list={t.listId !== 'default' ? listById.get(t.listId) : undefined}
        onToggle={toggle(t)}
        onPress={() => setEditorTask(t)}
        onReschedule={() => setRescheduleTask(t)}
        onLongPress={() => setQuickTask(t)}
      />
    ));

  const renderAttached = (eventId: string) => (
    <Angehaengt>
      {attachedByEvent.get(eventId)?.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          today={today}
          showDue="time-only"
          showEventLink={false}
          onToggle={toggle(t)}
          onPress={() => setEditorTask(t)}
          onReschedule={() => setRescheduleTask(t)}
          onLongPress={() => setQuickTask(t)}
        />
      ))}
    </Angehaengt>
  );

  // „Jetzt"-Marker: Teal-Punkt + Uhrzeit + dünne Linie, sitzt zwischen den
  // Timeline-Einträgen an der Stelle der aktuellen Uhrzeit.
  const nowMarker = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginVertical: 6 }}>
      <PulseDot color={colors.teal} />
      <Type variant="caption" tone="teal" tabular>Jetzt · {nowLabel}</Type>
      <View style={{ flex: 1, height: 1, borderRadius: 999, backgroundColor: colors.teal, opacity: 0.35 }} />
    </View>
  );

  // Sektionen des Tages als Liste — dazwischen Seams. Reihenfolge: überfällig →
  // Tagesplan (Termine + Aufgaben chronologisch) → ohne Uhrzeit → erledigt.
  const ueberfaellige = useNachschub(groups.overdue.length);
  const ohneZeit = useNachschub(groups.untimed.length);
  const hasOverdue = groups.overdue.length > 0;
  const hasPlan = timeline.length > 0 || allDayEvents.length > 0 || heuteGeburtstag.length > 0;
  const hasUntimed = groups.untimed.length > 0;
  const hasEvening = groups.evening.length > 0;
  const hasDone = doneToday.length > 0;
  const nothingAtAll = !hasOverdue && !hasPlan && !hasUntimed && !hasEvening && !hasDone;

  const sections: { id: string; node: React.ReactNode }[] = [];

  if (hasOverdue) {
    sections.push({
      id: 'overdue',
      node: (
      <View key="overdue">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Type variant="eyebrow" tone="danger">Überfällig · {groups.overdue.length}</Type>
          {/* Auto-Übernahme: alle überfälligen mit einem Tipp auf heute holen. */}
          <PressableScale
            accessibilityLabel="Alle überfälligen auf heute holen"
            onPress={adoptAll}
            pressedScale={0.97}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 8, marginRight: -8 }}
          >
            <CalendarCheck size={14} color={colors.teal} strokeWidth={2} />
            <Type variant="label" tone="teal">Auf heute</Type>
          </PressableScale>
        </View>
        <View style={{ marginTop: Spacing.xs }}>{renderRows(groups.overdue.slice(0, ueberfaellige.zahl))}</View>
        <Nachschub mehr={ueberfaellige.mehr} />
      </View>
      ),
    });
  }

  if (hasPlan) {
    sections.push({
      id: 'plan',
      node: (
      <View key="plan">
        <Type variant="eyebrow" tone="text3">Tagesplan</Type>
        <View style={{ marginTop: Spacing.xs }}>
          {heuteGeburtstag.map((g) => <GeburtstagZeile key={g.person.id} g={g} />)}
          {/* Ganztägige Termine zuerst — ohne Zeit-Slot, über der Timeline. */}
          {allDayEvents.map((ev) => (
            <React.Fragment key={ev.key}>
              <EventRow
                event={ev}
                calendar={calendarById.get(ev.calendarId)}
                day={today}
                showCalendarName={false}
                photoCount={photoCounts.get(ev.id) ?? 0}
                onPress={() => setEditorEvent(ev)}
              />
              {renderAttached(ev.id)}
            </React.Fragment>
          ))}
          {timeline.map((entry, i) => (
            <React.Fragment key={entry.key}>
              {i === nowIdx && nowMarker}
              {entry.kind === 'event' ? (
                <>
                  <EventRow
                    event={entry.event}
                    calendar={calendarById.get(entry.event.calendarId)}
                    day={today}
                    showCalendarName={false}
                    photoCount={photoCounts.get(entry.event.id) ?? 0}
                    onPress={() => setEditorEvent(entry.event)}
                  />
                  {renderAttached(entry.event.id)}
                </>
              ) : (
                <TaskRow
                  task={entry.task}
                  today={today}
                  showDue="time-only"
                  list={entry.task.listId !== 'default' ? listById.get(entry.task.listId) : undefined}
                  onToggle={toggle(entry.task)}
                  onPress={() => setEditorTask(entry.task)}
                  onReschedule={() => setRescheduleTask(entry.task)}
                  onLongPress={() => setQuickTask(entry.task)}
                />
              )}
            </React.Fragment>
          ))}
          {/* Marker ans Ende, wenn schon alles vorbei ist. */}
          {nowIdx === timeline.length && timeline.length > 0 && nowMarker}
        </View>
      </View>
      ),
    });
  }

  if (hasUntimed) {
    sections.push({
      id: 'untimed',
      node: (
      <View key="untimed">
        {/* „Tagsüber" nur, wenn es auch einen Abend gibt — sonst wäre die
            Unterscheidung eine Behauptung ohne Gegenstück. */}
        <Type variant="eyebrow" tone="text3">{hasEvening ? 'Tagsüber' : 'Ohne Uhrzeit'}</Type>
        <View style={{ marginTop: Spacing.xs }}>{renderRows(groups.untimed.slice(0, ohneZeit.zahl))}</View>
        <Nachschub mehr={ohneZeit.mehr} />
      </View>
      ),
    });
  }

  if (hasEvening) {
    sections.push({
      id: 'evening',
      node: (
        <View key="evening">
          {/* Die zweite Hälfte des Tages. Der Abend hat in Stoa ohnehin eine
              eigene Bedeutung (Abendbetrachtung) — hier schließt sich das. */}
          <Type variant="eyebrow" tone="text3">Abends</Type>
          <View style={{ marginTop: Spacing.xs }}>{renderRows(groups.evening)}</View>
        </View>
      ),
    });
  }

  if (hasDone) {
    sections.push({
      id: 'done',
      node: (
      <View key="done">
        {/* Erledigt heute — einklappbar, Abhaken bleibt sichtbar + rückholbar. */}
        <PressableScale
          accessibilityLabel={showCompleted ? 'Erledigte ausblenden' : 'Erledigte anzeigen'}
          onPress={() => {
            hapticSelect();
            setShowCompleted((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Type variant="eyebrow" tone="text3">Erledigt · {doneToday.length}</Type>
          <DisclosureChevron open={showCompleted} color={colors.text3} />
        </PressableScale>
        <Klapp offen={showCompleted}><View style={{ marginTop: Spacing.xs }}>{renderRows(doneToday)}</View></Klapp>
      </View>
      ),
    });
  }

  return (
    <View style={{ flex: 1 }}>
    <Screen
      mitZeile
      automaticallyAdjustKeyboardInsets
      scrollHandle={scrollHandle}
    >
      <Reveal>
        {/* Kopfzeile 1 — der RAHMEN: Datum links, Einstellungen rechts. Das
            Zahnrad stand vorher in einer Reihe mit Mikrofon, Assistent und
            Plus und sah damit aus wie eine vierte Tageshandlung. Es ist aber
            keine: es gehört zur App, nicht zum Tag. Oben neben dem Datum ist
            es da, wenn man es sucht, und sonst still. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Type variant="eyebrow" tone="text3">{dateLine}</Type>
          <PressableScale
            accessibilityLabel="Einstellungen öffnen"
            onPress={() => router.push('/einstellungen')}
            style={{ padding: Spacing.xs, marginRight: -Spacing.xs }}
          >
            <Settings size={17} color={colors.text3} strokeWidth={2} />
          </PressableScale>
        </View>

        {/* Kopfzeile 2 — die HANDLUNGEN des Tages, auf einer Linie mit der
            Begrüßung statt am unteren Rand des ganzen Kopfes. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, marginTop: Spacing.xs }}>
          {/* flex:1 + adjustsFontSize: Begrüßung kann nie abgeschnitten werden. */}
          <View style={{ flex: 1 }}>
            <Type variant="title" numberOfLines={1} adjustsFontSizeToFit>{greeting}</Type>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {apiKey.length > 0 && dictationAvailable && (
              <PressableScale
                accessibilityLabel="Dem Assistenten diktieren"
                onPress={openVoice}
                style={{ padding: Spacing.sm }}
              >
                <Mic size={20} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            )}
            <PressableScale
              accessibilityLabel={laeuft ? 'Assistent öffnen — es läuft noch etwas' : 'Assistent öffnen'}
              onPress={() => router.push('/chats')}
              style={{ padding: Spacing.sm }}
            >
              <Sparkles size={20} color={laeuft ? colors.teal : colors.text3} strokeWidth={2} />
              {/* Laeuft im Hintergrund noch eine Anfrage, sagt ein ruhiger Punkt
                  Bescheid — sonst weiss man nicht, dass es sich lohnt
                  zurueckzukommen. Kein Zaehler, kein Text. */}
              {laeuft && (
                <View style={{ position: 'absolute', top: 6, right: 6 }}>
                  <PulseDot color={colors.teal} size={6} />
                </View>
              )}
            </PressableScale>
            <NeuKnopf label="Neue Aufgabe" onPress={oeffneAufgabe} />
          </View>
        </View>

        {/* Kopfzeile 3 — der BOGEN, jetzt über die volle Breite statt neben den
            Symbolen eingezwängt. Trägt den gesetzten Satz, morgens die
            Einladung, sonst die Zusammenfassung.
            (Der Abend antwortet ab 18 Uhr in der Abendkarte.) */}
        <View style={{ gap: 2, marginTop: Spacing.xs }}>
            {intention || hour < 11 ? (
              <PressableScale
                accessibilityLabel={intention ? 'Ausrichtung ändern' : 'Ausrichtung für heute setzen'}
                onPress={() => {
                  hapticSelect();
                  setIntentionDraft(intention?.text ?? '');
                  setIntentionSheet(true);
                }}
                pressedScale={0.99}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
              >
                <Sun size={12} color={colors.teal} strokeWidth={2} />
                <Type variant="caption" tone={intention ? 'teal' : 'text3'} numberOfLines={1} style={{ flex: 1 }}>
                  {intention ? intention.text : 'Worauf kommt es heute an?'}
                </Type>
              </PressableScale>
            ) : (
              <Type variant="caption" tone={allDone ? 'teal' : 'text3'} tabular>{summary}</Type>
            )}
            {/* Der Verwalter — sichtbar NUR sonntags (und montags früh als
                Nachzügler). Eine Einladung, die jeden Tag dastünde, wäre eine
                Mahnung; so bleibt sie ein Angebot am richtigen Moment. */}
            {apiKey.length > 0 && weekReviewDue(today, hour) && (
              <PressableScale
                accessibilityLabel="Die Woche ansehen"
                onPress={() => {
                  hapticSelect();
                  router.push('/verwalter');
                }}
                pressedScale={0.99}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}
              >
                <CalendarDays size={12} color={colors.teal} strokeWidth={2} />
                <Type variant="caption" tone="teal" numberOfLines={1} style={{ flex: 1 }}>
                  Die Woche ansehen?
                </Type>
              </PressableScale>
            )}
        </View>
      </Reveal>

      {/* Erster Start: einmalige Begrüßung — verschwindet nach „Los geht's". */}
      <WelcomeCard onCalendarGranted={() => setCalGranted(true)} />

      <Reveal delay={90}>
        <GlassPanel>
          {/* Dünne Fortschrittslinie: der Tag bekommt einen Körper. */}
          {dayTotal > 0 && (
            <View style={{ marginBottom: Spacing.md }}>
              <ProgressLine ratio={doneCount / dayTotal} />
            </View>
          )}

          {isLoading && nothingAtAll ? (
            <LoadingState />
          ) : nothingAtAll ? (
            <Zeile>
            <EmptyState
              icon={<Sun size={20} color={colors.teal} strokeWidth={2} />}
              title="Nichts für heute"
              body="Kopf frei. Neues landet unten in der Eingabezeile — oder du genießt die Ruhe."
            />
            </Zeile>
          ) : (
            sections.map((s, i) => (
              <Zeile key={s.id}>
                {i > 0 && <Zeile><Seam marginVertical={Spacing.md} /></Zeile>}
                {s.node}
              </Zeile>
            ))
          )}
        </GlassPanel>
      </Reveal>

      {/* Wochenvorschau: kommende Tage, aufklappbar — nur Tage mit Erinnerungen. */}
      {upcoming.length > 0 && (
        <Reveal delay={160}>
          <GlassPanel>
            <Type variant="eyebrow" tone="text3">Nächste Tage</Type>
            {upcoming.map((day, i) => {
              const expanded = expandedDays.has(day.date);
              return (
                <Zeile key={day.date}>
                  {i > 0 && <Zeile><Seam marginVertical={Spacing.sm} /></Zeile>}
                  <PressableScale
                    accessibilityLabel={`${formatDayHeading(day.date, today)} ${expanded ? 'einklappen' : 'aufklappen'}`}
                    onPress={() => {
                      hapticSelect();
                      setExpandedDays((prev) => {
                        const next = new Set(prev);
                        if (next.has(day.date)) next.delete(day.date);
                        else next.add(day.date);
                        return next;
                      });
                    }}
                    pressedScale={0.99}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.sm, marginTop: i === 0 ? Spacing.xs : 0 }}
                  >
                    <Type variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{mitFeiertag(formatDayHeading(day.date, today), day.date)}</Type>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                      <Type variant="caption" tone="text3" tabular>{day.tasks.length + day.events.length + day.geburtstage.length}</Type>
                      <DisclosureChevron open={expanded} color={colors.text3} />
                    </View>
                  </PressableScale>
                  <Klapp offen={expanded}><View>
                      {day.geburtstage.map((g) => <GeburtstagZeile key={g.person.id} g={g} />)}
                      {day.events.map((ev) => (
                        <EventRow
                          key={ev.key}
                          event={ev}
                          calendar={calendarById.get(ev.calendarId)}
                          day={day.date}
                          showCalendarName={false}
                          photoCount={photoCounts.get(ev.id) ?? 0}
                          onPress={() => setEditorEvent(ev)}
                        />
                      ))}
                      {day.tasks.map((t) => (
                        <TaskRow
                          key={t.id}
                          task={t}
                          today={today}
                          showDue="time-only"
                          list={t.listId !== 'default' ? listById.get(t.listId) : undefined}
                          onToggle={toggle(t)}
                          onPress={() => setEditorTask(t)}
                          onReschedule={() => setRescheduleTask(t)}
                          onLongPress={() => setQuickTask(t)}
                        />
                      ))}
                    </View></Klapp>
                </Zeile>
              );
            })}
          </GlassPanel>
        </Reveal>
      )}

      {/* Abendbetrachtung — das Abend-Ritual am Ende des Tages (und der Seite). */}
      {(hour >= 18 || hasTodayJournal) && (
        <Reveal delay={upcoming.length > 0 ? 230 : 160}>
          <JournalCard
            // Neuer Tag, neue Karte — sonst schriebe man nach Mitternacht den
            // Text von gestern in den Eintrag von heute.
            key={today}
            today={today}
            onFocusInput={() => {
              // Im Browser rückt tastatur.web.ts jedes Feld ins Bild.
              if (Platform.OS === 'web') return;
              // Erst wenn Tastatur + Insets stehen, ans Ende ziehen.
              setTimeout(() => scrollHandle.current?.scrollToEnd({ animated: true }), 300);
            }}
          />
        </Reveal>
      )}

      {editorTask !== undefined && (
        <TaskEditorSheet
          task={editorTask}
          defaultDueDate={today}
          defaultTitle={neuTitel}
          onClose={() => {
            setEditorTask(undefined);
            setNeuTitel('');
          }}
          onSaved={() => {
            if (neuTitel.length > 0) zeileLeeren();
          }}
        />
      )}
      {rescheduleTask && <RescheduleSheet task={rescheduleTask} onClose={() => setRescheduleTask(null)} />}
      {quickTask && (
        <TaskQuickSheet
          task={quickTask}
          onClose={() => setQuickTask(null)}
          onReschedule={() => setRescheduleTask(quickTask)}
        />
      )}
      {editorEvent && (
        <EventEditorSheet event={editorEvent} defaultDate={today} calendars={calendars ?? []} onClose={() => setEditorEvent(null)} />
      )}
    </Screen>

    {/* Quick-Add klebt über der Tab-Bar — Gedanke rein, Kopf frei (§1). */}
    {/* Die Zeile bekommt die Termine, die dieser Bildschirm ohnehin geladen
        hat — so kann sie Fragen beantworten, ohne sie erneut zu holen. */}
    <QuickAdd zeigtTag={today} />
    <QuickVoiceSheet visible={voiceOpen} onClose={() => setVoiceOpen(false)} apiKey={apiKey} />
    <BottomSheet
      visible={intentionSheet}
      onClose={() => setIntentionSheet(false)}
      title="Ausrichtung"
      footer={
        <GlassButton
          accessibilityLabel="Ausrichtung sichern"
          onPress={() => {
            hapticSuccess();
            setDayIntention(today, intentionDraft);
            setIntentionSheet(false);
          }}
        >
          <Type variant="label" tone="auf">Sichern</Type>
        </GlassButton>
      }
    >
      <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.sm }}>
        Worauf kommt es heute an? Ein Satz genügt — leer lassen löscht ihn wieder.
      </Type>
      <TextInput
        value={intentionDraft}
        onChangeText={setIntentionDraft}
        placeholder="Den Vertrag zu Ende lesen."
        placeholderTextColor={colors.text3}
        accessibilityLabel="Ausrichtung für heute"
        multiline
        {...keyboardDoneProps}
        style={[
          { minHeight: 64, padding: Spacing.md, borderRadius: R.md, backgroundColor: colors.chip, color: colors.text, fontSize: T.md, lineHeight: 22, textAlignVertical: 'top' },
          webNoOutline,
        ]}
      />
    </BottomSheet>
    </View>
  );
}
