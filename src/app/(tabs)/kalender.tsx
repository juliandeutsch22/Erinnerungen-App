// kalender.tsx — Kalender-Tab: Monatsansicht + Tages-Agenda. Zeigt Termine
// ALLER in iOS eingerichteten Kalender (iCloud, Google, Outlook, … via
// EventKit) UND die eigenen Erinnerungen des Tages. Termine lassen sich
// anlegen, bearbeiten und löschen; Erinnerungen öffnen ihren Editor.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Images, Sun, Target } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View } from 'react-native';

import { CalendarMonth, type MonthAnchor, monthGridRange } from '@/components/CalendarMonth';
import { DayTimeAxis } from '@/components/DayTimeAxis';
import { EventEditorSheet } from '@/components/EventEditorSheet';
import { WeekStrip } from '@/components/WeekStrip';
import { GeburtstagZeile } from '@/components/GeburtstagZeile';
import { BuchungZeile } from '@/components/haushalt/BuchungZeile';
import { EventRow } from '@/components/EventRow';
import { Segment } from '@/components/Segment';
import { GlassPanel } from '@/components/GlassPanel';
import { KalenderHinweis } from '@/components/KalenderHinweis';
import { NeuKnopf } from '@/components/NeuKnopf';
import { useZeileDraft } from '@/lib/zeileDraft';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { QuickAdd } from '@/components/QuickAdd';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState, LoadingState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { Angehaengt } from '@/components/Angehaengt';
import { TaskRow } from '@/components/TaskRow';
import { Type } from '@/components/Type';
import { usePhotoCounts } from '@/data/photoQueries';
import { useDeviceCalendars, useDeviceEvents } from '@/data/calendarQueries';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task , List } from '@/data/types';
import { bucketEventsByDay, deadlinesByDay } from '@/lib/calendarLogic';
import { anTerminen, byTimeThenCreation, isCurrent, isOpen, listProgress, projectShowsDeadline } from '@/lib/taskLogic';
import { buildDayTimeline } from '@/lib/dayTimeline';
import { addDays, deadlineLabel, formatDayHeading, parseDateStr } from '@/lib/dates';
import { deviceCalendarAvailable, type DeviceEvent, ensureCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { hapticSelect } from '@/lib/haptics';
import { type Geburtstag, geburtstageAm } from '@/lib/geburtstage';
import { alleVorkommen } from '@/lib/haushalt';
import { useBuchungen } from '@/data/haushaltQueries';
import { usePeople } from '@/data/personQueries';
import { useSettings } from '@/theme/settings.store';
import { Zeile } from '@/components/Zeile';
import { useFeiertag } from '@/lib/useFeiertag';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

type Permission = 'unknown' | 'granted' | 'denied';

export default function KalenderScreen() {
  const colors = useColors();
  const ton = useListenTon();
  const router = useRouter();
  const today = useToday();
  const t = parseDateStr(today);
  const photoCounts = usePhotoCounts();

  const [permission, setPermission] = useState<Permission>(kalenderOhneFrage ? 'granted' : deviceCalendarAvailable ? 'unknown' : 'denied');
  const [anchor, setAnchor] = useState<MonthAnchor>({ year: t.getFullYear(), month: t.getMonth() });
  const [selected, setSelected] = useState(today);
  const [view, setView] = useState<'monat' | 'woche'>('monat');

  // Wochenansicht: Tageswahl zieht den Anker mit, damit die Event-Range
  // (Monatsgitter enthält volle Wochen) den Tag immer abdeckt.
  const selectDay = (day: string) => {
    setSelected(day);
    const d = parseDateStr(day);
    setAnchor({ year: d.getFullYear(), month: d.getMonth() });
  };
  // Steht die Auswahl auf heute, wandert sie um Mitternacht mit.
  const [letzterTag, setLetzterTag] = useState(today);
  if (letzterTag !== today) {
    setLetzterTag(today);
    if (selected === letzterTag) selectDay(today);
  }
  // Von anderswo auf einen bestimmten Tag (Feiertag aus der Suche). `n` macht auch
  // denselben Wunsch zum neuen, wenn man inzwischen weitergeblättert hat.
  const { tag, n } = useLocalSearchParams<{ tag?: string; n?: string }>();
  const wunsch = tag && /^\d{4}-\d\d-\d\d$/.test(tag) ? `${tag} ${n ?? ''}` : null;
  const [erfuellt, setErfuellt] = useState<string | null>(null);
  if (wunsch !== erfuellt) {
    setErfuellt(wunsch);
    if (wunsch) selectDay(wunsch.slice(0, 10));
  }
  const frei = useFeiertag()(selected);
  const [editorEvent, setEditorEvent] = useState<DeviceEvent | null | undefined>(undefined);

  // „+" erbt, was in der EINEN Zeile steht (siehe „Heute"). Geleert wird sie
  // erst, wenn wirklich ein Termin entstanden ist.
  const zeileLeeren = useZeileDraft((s) => s.leeren);
  const [neuTitel, setNeuTitel] = useState('');
  const oeffneTermin = () => {
    setNeuTitel(useZeileDraft.getState().text.trim());
    setEditorEvent(null);
  };
  const [editorTask, setEditorTask] = useState<Task | null>(null);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);

  useEffect(() => {
    if (!deviceCalendarAvailable) return;
    void ensureCalendarPermission().then((granted) => setPermission(granted ? 'granted' : 'denied'));
  }, []);

  const granted = permission === 'granted';
  const { from, to } = monthGridRange(anchor);
  const { data: calendars } = useDeviceCalendars(granted);
  const { data: events, isLoading: eventsLoading, isPlaceholderData: blaettert, isError: nichtLesbar } = useDeviceEvents(from, to, granted);
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const complete = useCompleteTask();
  const reopen = useReopenTask();

  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);
  const calendarById = useMemo(() => new Map((calendars ?? []).map((c) => [c.id, c])), [calendars]);

  // Tages-Buckets für Marker + Agenda.
  const eventsByDay = useMemo(() => bucketEventsByDay(events ?? [], from, to), [events, from, to]);
  const openTaskDays = useMemo(() => {
    const set = new Map<string, Task[]>();
    for (const task of tasks ?? []) {
      // Wie auf „Heute“: Wartendes und Schlummerndes ist an dem Tag nicht dran.
      if (!task.dueDate || !isOpen(task) || !isCurrent(task, task.dueDate)) continue;
      if (task.dueDate < from || task.dueDate > to) continue;
      const arr = set.get(task.dueDate) ?? [];
      arr.push(task);
      set.set(task.dueDate, arr);
    }
    return set;
  }, [tasks, from, to]);

  // Vernetzung: Listen mit Deadline sind Projekte — der Kalender zeigt sie jetzt.
  // Nur LAUFENDE Projekte gehören in den Kalender. Vorher landete hier auch ein
  // Projekt, in dem längst alles erledigt war — mit „x Tage überfällig" darunter.
  const laufendeListen = useMemo(() => {
    const byList = new Map<string, Task[]>();
    for (const t of tasks ?? []) {
      const arr = byList.get(t.listId) ?? [];
      arr.push(t);
      byList.set(t.listId, arr);
    }
    return (lists ?? []).filter((l) => projectShowsDeadline(l, listProgress(byList.get(l.id) ?? [])));
  }, [lists, tasks]);
  const deadlineDays = useMemo(() => deadlinesByDay(laufendeListen, from, to), [laufendeListen, from, to]);
  const dayDeadlines = deadlineDays.get(selected) ?? [];

  const { data: people } = usePeople();
  const geburtstage = useMemo(() => {
    const m = new Map<string, Geburtstag[]>();
    if (!(people ?? []).some((p) => p.geburtstag)) return m;
    for (let tag = from; tag <= to; tag = addDays(tag, 1)) {
      const g = geburtstageAm(people ?? [], tag, (eventsByDay.get(tag) ?? []).map((e) => e.title));
      if (g.length > 0) m.set(tag, g);
    }
    return m;
  }, [people, from, to, eventsByDay]);

  const markers = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const [day, dayEvents] of eventsByDay) {
      const colorsForDay: string[] = [];
      for (const ev of dayEvents) {
        const c = ton(calendarById.get(ev.calendarId)?.color ?? colors.teal);
        if (!colorsForDay.includes(c)) colorsForDay.push(c);
      }
      map.set(day, colorsForDay);
    }
    // Aufgaben als Teal-Punkt (vorn — die eigene App zuerst).
    for (const day of openTaskDays.keys()) {
      map.set(day, [colors.teal, ...(map.get(day) ?? [])]);
    }
    for (const day of geburtstage.keys()) {
      const cur = map.get(day) ?? [];
      if (!cur.includes(colors.teal)) map.set(day, [colors.teal, ...cur]);
    }
    // Projekt-Deadlines als eigener Punkt neben den Aufgaben.
    for (const day of deadlineDays.keys()) {
      const cur = map.get(day) ?? [];
      if (!cur.includes(colors.warning)) map.set(day, [...cur, colors.warning]);
    }
    return map;
  }, [eventsByDay, openTaskDays, geburtstage, deadlineDays, calendarById, colors.teal, colors.warning]);

  const dayEvents = eventsByDay.get(selected) ?? [];
  const dayGeburtstage = geburtstage.get(selected) ?? [];
  const haushalt = useSettings((s) => s.haushalt);
  const { data: buchungen } = useBuchungen();
  const dayBuchungen = useMemo(() => (haushalt ? alleVorkommen(buchungen ?? [], selected, selected) : []), [haushalt, buchungen, selected]);
  const dayTasks = useMemo(
    () => (openTaskDays.get(selected) ?? []).slice().sort(byTimeThenCreation),
    [openTaskDays, selected],
  );
  // Was an einem Termin dieses Tages hängt, steht eingerückt unter ihm.
  const anTermin = useMemo(() => {
    const offen = (tasks ?? []).filter((x) => isOpen(x) && (x.dueDate === null || x.dueDate === selected));
    return anTerminen(offen, new Set(dayEvents.map((e) => e.id)), selected);
  }, [tasks, dayEvents, selected]);
  const freieTasks = useMemo(() => {
    const angehaengt = new Set([...anTermin.values()].flat().map((t) => t.id));
    return dayTasks.filter((t) => !angehaengt.has(t.id));
  }, [dayTasks, anTermin]);

  // Wochenansicht: Stundenachse (Einträge mit Zeit) + „Ohne Uhrzeit"-Rest.
  const timeline = useMemo(() => buildDayTimeline(dayEvents, dayTasks, selected), [dayEvents, dayTasks, selected]);
  const untimedEvents = useMemo(() => dayEvents.filter((e) => e.allDay), [dayEvents]);
  const untimedTasks = useMemo(
    // Ohne eigenes Datum, aber an einem Termin dieses Tages: gehört hierher.
    () => [...dayTasks.filter((t) => !t.dueTime), ...[...anTermin.values()].flat().filter((t) => t.dueDate === null)],
    [dayTasks, anTermin],
  );

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  const writableExists = (calendars ?? []).some((c) => c.allowsModifications);

  // Langes Drücken auf einen Tag: Tag wählen und (wenn möglich) direkt einen
  // neuen Termin für diesen Tag anlegen.
  const handleDayLongPress = (day: string) => {
    hapticSelect();
    setSelected(day);
    if (granted && writableExists) setEditorEvent(null);
  };

  const dayCount = dayEvents.length + freieTasks.length + [...anTermin.values()].flat().length + dayDeadlines.length + dayGeburtstage.length;

  return (
    <View style={{ flex: 1 }}>
    <Screen mitZeile>
      <Reveal>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View style={{ gap: Spacing.xs, flex: 1 }}>
            <Type variant="title">Kalender</Type>
            {/* Ruhige Zähl-Zeile — dieselbe Stimme wie die Tages-Bilanz auf Heute. */}
            <Type variant="caption" tone="text3" tabular>
              {(() => {
                const n = (eventsByDay.get(today)?.length ?? 0) + (openTaskDays.get(today)?.length ?? 0) + (geburtstage.get(today)?.length ?? 0);
                return n === 0 ? 'Heute nichts geplant' : n === 1 ? 'Heute 1 Eintrag' : `Heute ${n} Einträge`;
              })()}
            </Type>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <PressableScale
              accessibilityLabel="Rückblick öffnen"
              onPress={() => router.push('/rueckblick')}
              style={{ padding: Spacing.sm }}
            >
              <Images size={21} color={colors.text3} strokeWidth={2} />
            </PressableScale>
            {granted && writableExists && (
              <NeuKnopf label="Neuer Termin" onPress={oeffneTermin} />
            )}
          </View>
        </View>
      </Reveal>

      <Reveal delay={80}>
        <GlassPanel>
          {/* Monat ↔ Woche — die Woche zeigt unten die Stundenachse des Tags. */}
          <View style={{ marginBottom: Spacing.md }}>
            <Segment
              werte={[
                { value: 'monat', label: 'Monat', accessibilityLabel: 'Monatsansicht' },
                { value: 'woche', label: 'Woche', accessibilityLabel: 'Wochenansicht' },
              ]}
              wert={view}
              onWahl={setView}
            />
          </View>
          {view === 'monat' ? (
            <CalendarMonth anchor={anchor} onAnchorChange={setAnchor} selected={selected} onSelect={setSelected} markers={markers} onDayLongPress={handleDayLongPress} />
          ) : (
            <WeekStrip selected={selected} today={today} markers={markers} onSelect={selectDay} />
          )}
        </GlassPanel>
      </Reveal>

      <Reveal delay={140}>
        <GlassPanel>
          {/* Kopf: gewählter Tag mit Teal-Akzent — visuell an die Grid-Auswahl gebunden. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              {/* Punkt trägt Teal nur für heute — sonst neutral wie der Text daneben. */}
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: selected === today ? colors.teal : colors.border3 }} />
              <Type variant="eyebrow" tone={selected === today ? 'teal' : 'text3'}>{formatDayHeading(selected, today)}</Type>
            </View>
            {dayCount > 0 && <Type variant="caption" tone="text3" tabular>{dayCount}</Type>}
          </View>
          {frei && <Type variant="label" tone="teal" style={{ marginTop: Spacing.xs }}>{frei}</Type>}

          {/* Inhalt fadet bei jedem Tageswechsel neu ein (Grid ↔ Agenda verbunden). */}
          {/* Erst wenn die Termine da sind — sonst schöben sie die Aufgaben nach unten. */}
          {!eventsLoading && <Reveal key={selected} delay={0}>
          {dayGeburtstage.map((g) => <GeburtstagZeile key={g.person.id} g={g} />)}
          {/* Projekt-Deadlines des Tages — ruhig, tippbar, führt ins Projekt. */}
          {dayDeadlines.map((l: List) => (
            <PressableScale
              key={l.id}
              accessibilityLabel={`Projekt ${l.name} öffnen`}
              onPress={() => router.push(`/liste/${l.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm }}
            >
              <Target size={15} color={colors.warning} strokeWidth={2} />
              <View style={{ flex: 1 }}>
                <Type variant="body" numberOfLines={1}>{l.name}</Type>
                <Type variant="caption" tone="text3">{l.goal ? l.goal : 'Projekt-Deadline'}</Type>
              </View>
              <Type variant="caption" tone="warning">{deadlineLabel(l.deadline!, today)}</Type>
            </PressableScale>
          ))}
          {/* Termine des Tages */}
          {permission === 'denied' && deviceCalendarAvailable && (
            <EmptyState
              title="Kein Kalenderzugriff"
              body="Erlaube den Zugriff unter iOS-Einstellungen → Stoa → Kalender, dann erscheinen deine Termine hier."
            />
          )}
          {!deviceCalendarAvailable && (
            <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }}>
              Gerätekalender sind nur in der App auf dem iPhone verfügbar.
            </Type>
          )}
          {granted && nichtLesbar && (
            <Type variant="caption" tone="warning" style={{ marginTop: Spacing.xs }}>Die Termine ließen sich nicht laden. Öffne Stoa noch einmal.</Type>
          )}
          {granted && blaettert && dayEvents.length === 0 && <LoadingState label="Termine werden geladen…" />}
          {granted && !blaettert && !nichtLesbar && dayEvents.length === 0 && dayTasks.length === 0 && dayDeadlines.length + dayGeburtstage.length + dayBuchungen.length === 0 && (
            <EmptyState icon={<Sun size={20} color={colors.teal} strokeWidth={2} />} body="Nichts geplant an diesem Tag." />
          )}
          {view === 'woche' && (dayEvents.length > 0 || dayTasks.length > 0) ? (
            <>
              {/* Stundenachse: Termine als Blöcke, Aufgaben mit Uhrzeit als Chips. */}
              <DayTimeAxis
                entries={timeline}
                calendarById={calendarById}
                onPressEvent={(e) => setEditorEvent(e.event)}
                onPressTask={(e) => setEditorTask(e.task)}
              />
              {(untimedEvents.length > 0 || untimedTasks.length > 0) && (
                <>
                  <Seam marginVertical={Spacing.md} />
                  <Type variant="eyebrow" tone="text3">Ohne Uhrzeit</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {untimedEvents.map((ev) => (
                      <EventRow
                        key={ev.key}
                        event={ev}
                        calendar={calendarById.get(ev.calendarId)}
                        day={selected}
                        photoCount={photoCounts.get(ev.id) ?? 0}
                        onPress={() => setEditorEvent(ev)}
                      />
                    ))}
                    {untimedTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        showDue="time-only"
                        list={task.listId !== 'default' ? listById.get(task.listId) : undefined}
                        onToggle={toggle(task)}
                        onPress={() => setEditorTask(task)}
                        onReschedule={() => setRescheduleTask(task)}
                        onLongPress={() => setQuickTask(task)}
                      />
                    ))}
                  </View>
                </>
              )}
            </>
          ) : (
            <>
          {granted && dayEvents.length > 0 && (
            <View style={{ marginTop: Spacing.xs }}>
              {dayEvents.map((ev) => (
                <React.Fragment key={ev.key}>
                  <EventRow
                    event={ev}
                    calendar={calendarById.get(ev.calendarId)}
                    day={selected}
                    photoCount={photoCounts.get(ev.id) ?? 0}
                    onPress={() => setEditorEvent(ev)}
                  />
                  <Angehaengt>
                    {anTermin.get(ev.id)?.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        today={today}
                        showDue="time-only"
                        showEventLink={false}
                        onToggle={toggle(task)}
                        onPress={() => setEditorTask(task)}
                        onReschedule={() => setRescheduleTask(task)}
                        onLongPress={() => setQuickTask(task)}
                      />
                    ))}
                  </Angehaengt>
                </React.Fragment>
              ))}
            </View>
          )}

          {/* Aufgaben des Tages */}
          {freieTasks.length > 0 && (
            <>
              {(dayEvents.length > 0 || permission === 'denied') && <Seam marginVertical={Spacing.md} />}
              <Type variant="eyebrow" tone="teal">Aufgaben</Type>
              <View style={{ marginTop: Spacing.xs }}>
                {freieTasks.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    today={today}
                    showDue="time-only"
                    list={task.listId !== 'default' ? listById.get(task.listId) : undefined}
                    onToggle={toggle(task)}
                    onPress={() => setEditorTask(task)}
                    onReschedule={() => setRescheduleTask(task)}
                    onLongPress={() => setQuickTask(task)}
                  />
                ))}
              </View>
            </>
          )}
            </>
          )}
          {dayBuchungen.length > 0 && (
            <>
              {dayCount > 0 && <Seam marginVertical={Spacing.md} />}
              <Type variant="eyebrow" tone="text3" style={{ marginTop: dayCount > 0 ? 0 : Spacing.sm }}>Haushaltsbuch</Type>
              {dayBuchungen.map((v) => (
                <Zeile key={`${v.buchung.id}-${v.tag}`}>
                  <BuchungZeile v={v} today={today} />
                </Zeile>
              ))}
            </>
          )}
          </Reveal>}
        </GlassPanel>
      </Reveal>

      {granted && (
        <Reveal delay={200}>
          {Platform.OS === 'web' ? (
            <KalenderHinweis />
          ) : (
            <Type variant="caption" tone="text3" style={{ textAlign: 'center' }}>
              Google-, Outlook- oder andere Kalender? In den iOS-Einstellungen unter Apps → Kalender → Accounts hinzufügen — sie erscheinen hier automatisch.
            </Type>
          )}
        </Reveal>
      )}

      {editorEvent !== undefined && (
        <EventEditorSheet
          event={editorEvent}
          defaultDate={selected}
          defaultTitle={neuTitel}
          calendars={calendars ?? []}
          onClose={() => {
            setEditorEvent(undefined);
            setNeuTitel('');
          }}
          onSaved={() => {
            if (neuTitel.length > 0) zeileLeeren();
          }}
        />
      )}
      {editorTask && <TaskEditorSheet task={editorTask} onClose={() => setEditorTask(null)} />}
      {rescheduleTask && <RescheduleSheet task={rescheduleTask} onClose={() => setRescheduleTask(null)} />}
      {quickTask && (
        <TaskQuickSheet
          task={quickTask}
          onClose={() => setQuickTask(null)}
          onReschedule={() => setRescheduleTask(quickTask)}
        />
      )}
    </Screen>
    {/* Der ausgewaehlte Tag ist der Kontext: was hier ohne eigenes
        Datum getippt wird, landet auf ihm. Der Chip zeigt es an. */}
    <QuickAdd basisDatum={selected} />
    </View>
  );
}
