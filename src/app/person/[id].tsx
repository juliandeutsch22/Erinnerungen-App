// person/[id].tsx — alles zu einer Person an einem Ort.
//
// Der Moment, in dem dieser Bildschirm trägt, ist der, in dem man jemanden
// zufällig trifft: „Ach, da war doch was" — und dann steht es hier, statt auf
// drei Bildschirme verteilt zu sein (Aufgabe im Projekt, Notiz im Datumsstapel,
// Chat in der Chat-Liste).
//
// Reihenfolge nach Dringlichkeit der Frage: Worauf warte ich bei ihr/ihm?
// Was habe ich mit ihr/ihm vor? Was weiß ich? Worüber habe ich nachgedacht?
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Cake, CalendarDays, ChevronLeft, ChevronRight, Mail, Pencil, Phone, Plus, UserRound } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { Kosten } from '@/components/haushalt/Kosten';
import { LinkedChats } from '@/components/LinkedChats';
import { LinkedNotes } from '@/components/LinkedNotes';
import { Nachschub } from '@/components/Nachschub';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { PersonEditorSheet } from '@/components/PersonEditorSheet';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { Segment } from '@/components/Segment';
import { EmptyState, LoadingState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { Type } from '@/components/Type';
import { Zeile } from '@/components/Zeile';
import { useDeviceEvents } from '@/data/calendarQueries';
import { useEventPeople } from '@/data/eventPersonQueries';
import { usePeople } from '@/data/personQueries';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { addDays, formatDueDate, toDateStr } from '@/lib/dates';
import { type DeviceEvent, hasCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { geburtstagText, naechsterGeburtstag } from '@/lib/geburtstage';
import { hapticSelect } from '@/lib/haptics';
import { isExpired, isOpen, isWaiting } from '@/lib/taskLogic';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';
import { oeffneMail } from '@/lib/mail';
import { useNachschub } from '@/lib/nachschub';
import { terminWeg } from '@/lib/terminWeg';
import { kommendeTermine, nachMonat, vergangenes } from '@/lib/vergangenes';
import { zurueck } from '@/lib/zurueck';

const FAECHER = [
  { value: 'anstehend', label: 'Anstehend' },
  { value: 'vergangen', label: 'Vergangen' },
] as const;
/** So viele kommende Termine stehen gleich da. */
const ZUERST = 5;
/** Das iPhone gibt Termine nur in Fenstern bis zu vier Jahren her. */
const ZURUECK_TAGE = 3 * 365;

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = useToday();

  const personen = usePeople();
  const people = personen.data;
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const hasKey = useSettings((s) => s.geminiApiKey.length > 0);
  const haushalt = useSettings((s) => s.haushalt);
  const complete = useCompleteTask();
  const reopen = useReopenTask();

  const [editorTask, setEditorTask] = useState<Task | null | undefined>(undefined);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);
  const [bearbeiten, setBearbeiten] = useState(false);

  const person = useMemo(() => (people ?? []).find((p) => p.id === id), [people, id]);
  const fehlt = useFehlt(!!person, personen);
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);

  const meine = useMemo(() => (tasks ?? []).filter((t) => t.personId === id), [tasks, id]);
  // Verfallenes ist vorbei, auch ohne Haken.
  const aktuell = useMemo(() => meine.filter((t) => isOpen(t) && !isExpired(t, today)), [meine, today]);
  const wartend = useMemo(() => aktuell.filter((t) => isWaiting(t)), [aktuell]);
  const offen = useMemo(() => aktuell.filter((t) => !isWaiting(t)), [aktuell]);
  const [fach, setFach] = useState<(typeof FAECHER)[number]['value']>('anstehend');
  const [alleTermine, setAlleTermine] = useState(false);
  // Termine: die Verknüpfung gehört uns, der Termin dem Gerätekalender.
  // Ein Jahr voraus: der Zahnarzt in drei Monaten gehört hierher.
  const [calGranted, setCalGranted] = useState(kalenderOhneFrage);
  useEffect(() => {
    void hasCalendarPermission().then(setCalGranted);
  }, []);
  const { data: events } = useDeviceEvents(today, addDays(today, 365), calGranted);
  // Was war, wird erst geholt, wenn jemand danach fragt.
  const frueher = useDeviceEvents(addDays(today, -ZURUECK_TAGE), addDays(today, -1), calGranted && fach === 'vergangen');
  const { data: eventLinks } = useEventPeople();
  const termine = useMemo(() => new Set((eventLinks ?? []).filter((l) => l.personId === id).map((l) => l.eventId)), [eventLinks, id]);
  const kommend = useMemo(() => kommendeTermine((events ?? []).filter((e) => termine.has(e.id)), today), [events, termine, today]);
  const verlauf = useMemo(() => vergangenes((frueher.data ?? []).filter((e) => termine.has(e.id)), meine, today), [frueher.data, termine, meine, today]);

  const { zahl: zeige, mehr } = useNachschub(verlauf.length, fach);

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  const zurueckKnopf = (
    <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
      <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
    </PressableScale>
  );

  if (fehlt) return <NichtGefunden title="Diese Person gibt es nicht mehr" body="Vielleicht wurde sie gelöscht — was an ihr hing, ist geblieben." />;
  if (!person) return <Screen withTabBar={false}>{zurueckKnopf}</Screen>;

  const renderRow = (t: Task) => (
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
  );

  const terminZeile = (e: DeviceEvent) => (
    <PressableScale
      key={e.key}
      accessibilityLabel={`Termin „${e.title}" öffnen`}
      onPress={() => router.push(terminWeg(e.id, toDateStr(e.start)))}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
    >
      {/* So breit wie das Kästchen einer Aufgabe: beide stehen in einer Liste. */}
      <View style={{ width: 24, alignItems: 'center' }}>
        <CalendarDays size={18} color={colors.text3} strokeWidth={2} />
      </View>
      <View style={{ flex: 1 }}>
        <Type variant="body" numberOfLines={1}>{e.title}</Type>
        <Type variant="caption" tone="text3" tabular>
          {formatDueDate(toDateStr(e.start), today)}
          {e.allDay ? '' : `, ${String(e.start.getHours()).padStart(2, '0')}:${String(e.start.getMinutes()).padStart(2, '0')}`}
          {e.location ? ` · ${e.location}` : ''}
        </Type>
      </View>
      <ChevronRight size={15} color={colors.text3} strokeWidth={2} />
    </PressableScale>
  );

  const leer = meine.length === 0 && termine.size === 0;

  return (
    <Screen withTabBar={false} contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.xl }}>
      <Reveal>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {zurueckKnopf}
          {/* Bearbeiten läuft seit v1.75.0 über dasselbe Sheet wie das Anlegen
              (`PersonEditorSheet`) statt über einen zweiten Inline-Editor, den
              es nur hier gab — mit Telefon, E-Mail und dem Weg ins Adressbuch
              wären das sonst zwei Formulare gewesen, die auseinanderlaufen. */}
          <PressableScale
            accessibilityLabel="Person bearbeiten"
            onPress={() => {
              hapticSelect();
              setBearbeiten(true);
            }}
            style={{ padding: Spacing.sm }}
          >
            <Pencil size={18} color={colors.text3} strokeWidth={2} />
          </PressableScale>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs }}>
          <UserRound size={26} color={colors.teal} strokeWidth={2.2} />
          <Type variant="title" style={{ flexShrink: 1 }}>{person.name}</Type>
        </View>
        {person.note && <Type variant="body" tone="text2" style={{ marginTop: Spacing.xs }}>{person.note}</Type>}

        {/* Nummer und E-Mail sind ANTIPPBAR — das ist der eigentliche Ertrag
            des Imports. „Angebot vom Dachdecker" wartet, man tippt den
            Person an, tippt die Nummer an, und telefoniert. Ohne das wäre
            eine gespeicherte Nummer nur Text zum Abschreiben. */}
        {(person.phone || person.email || person.geburtstag) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm }}>
            {person.phone && (
              <PressableScale
                accessibilityLabel={`${person.name} anrufen`}
                onPress={() => {
                  hapticSelect();
                  void Linking.openURL(`tel:${person.phone!.replace(/\s+/g, '')}`);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: Spacing.md, minHeight: 40, borderRadius: R.md, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border2 }}
              >
                <Phone size={14} color={colors.teal} strokeWidth={2} />
                <Type variant="label" tone="teal" tabular>{person.phone}</Type>
              </PressableScale>
            )}
            {person.email && (
              <PressableScale
                accessibilityLabel={`${person.name} eine E-Mail schreiben`}
                onPress={() => {
                  hapticSelect();
                  void oeffneMail(person.email!);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: Spacing.md, minHeight: 40, borderRadius: R.md, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border2 }}
              >
                <Mail size={14} color={colors.teal} strokeWidth={2} />
                <Type variant="label" tone="teal" numberOfLines={1} style={{ maxWidth: 200 }}>{person.email}</Type>
              </PressableScale>
            )}
            {person.geburtstag && (() => {
              const g = naechsterGeburtstag(person.geburtstag, today);
              return (
                <PressableScale
                  accessibilityLabel={`Geburtstag ${geburtstagText(person.geburtstag)}, im Kalender zeigen`}
                  onPress={() => {
                    hapticSelect();
                    router.push({ pathname: '/kalender', params: { tag: g.tag, n: String(Date.now()) } });
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: Spacing.md, minHeight: 40, borderRadius: R.md, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border2 }}
                >
                  <Cake size={14} color={colors.teal} strokeWidth={2} />
                  <Type variant="label" tone="teal" tabular>
                    {geburtstagText(person.geburtstag)}
                    {g.in === 0 ? (g.alter ? ` · wird heute ${g.alter}` : ' · heute') : g.alter ? ` · wird ${g.alter}` : ''}
                  </Type>
                </PressableScale>
              );
            })()}
          </View>
        )}
      </Reveal>

      <Reveal delay={90}>
        <GlassPanel>
          {leer ? (
            <EmptyState
              icon={<UserRound size={20} color={colors.teal} strokeWidth={2} />}
              title="Noch nichts zugeordnet"
              body="Aufgaben und Termine mit dieser Person laufen hier zusammen."
            />
          ) : (
            <>
              <Segment werte={FAECHER} wert={fach} onWahl={setFach} />
              <View style={{ height: Spacing.md }} />
              {/* Eigener Abschnitt je Fach: er wechselt als Ganzes, statt dass jede Zeile zugeht. */}
              {fach === 'anstehend' ? (
                <Reveal key="anstehend" distance={0}>
                  {wartend.length > 0 && (
                    <Zeile>
                      <Type variant="eyebrow" tone="teal">Warten auf · {wartend.length}</Type>
                      <View style={{ marginTop: Spacing.xs }}>{wartend.map(renderRow)}</View>
                    </Zeile>
                  )}

                  {offen.length > 0 && (
                    <Zeile>
                      {wartend.length > 0 && <Seam marginVertical={Spacing.md} />}
                      <Type variant="eyebrow" tone="text3">Offen · {offen.length}</Type>
                      <View style={{ marginTop: Spacing.xs }}>{offen.map(renderRow)}</View>
                    </Zeile>
                  )}

                  {/* Termine stehen zwischen dem, was zu TUN ist, und dem, was man
                      WEISS — sie sind beides ein bisschen. */}
                  {kommend.length > 0 && (
                    <Zeile>
                      {(wartend.length > 0 || offen.length > 0) && <Seam marginVertical={Spacing.md} />}
                      <Type variant="eyebrow" tone="text3">Termine · {kommend.length}</Type>
                      <View style={{ marginTop: Spacing.xs }}>
                        {(alleTermine ? kommend : kommend.slice(0, ZUERST)).map(terminZeile)}
                      </View>
                      {!alleTermine && kommend.length > ZUERST && (
                        <PressableScale
                          accessibilityLabel={`Alle ${kommend.length} Termine anzeigen`}
                          onPress={() => {
                            hapticSelect();
                            setAlleTermine(true);
                          }}
                          style={{ alignSelf: 'flex-start', paddingVertical: Spacing.sm }}
                        >
                          <Type variant="label" tone="teal">Alle {kommend.length} anzeigen</Type>
                        </PressableScale>
                      )}
                    </Zeile>
                  )}

                  {wartend.length + offen.length + kommend.length === 0 && <EmptyState body="Gerade steht nichts an." />}
                </Reveal>
              ) : frueher.isLoading ? (
                <LoadingState />
              ) : verlauf.length === 0 ? (
                <EmptyState body="Erledigte Aufgaben und vergangene Termine sammeln sich hier." />
              ) : (
                <Reveal key="vergangen" distance={0}>
                  {nachMonat(verlauf.slice(0, zeige), today).map((m, i) => (
                    <View key={m.key}>
                      {i > 0 && <Seam marginVertical={Spacing.md} />}
                      <Type variant="eyebrow" tone="text3">{m.label}</Type>
                      <View style={{ marginTop: Spacing.xs }}>
                        {m.eintraege.map((e) => (e.art === 'termin' ? terminZeile(e.termin) : renderRow(e.aufgabe)))}
                      </View>
                    </View>
                  ))}
                  <Nachschub mehr={mehr} />
                </Reveal>
              )}
            </>
          )}
        </GlassPanel>
      </Reveal>

      <Reveal delay={150}>
        <GlassButton variant="secondary" accessibilityLabel={`Neue Aufgabe mit ${person.name}`} onPress={() => setEditorTask(null)}>
          <Plus size={18} color={colors.teal} strokeWidth={2.4} />
          <Type variant="label" tone="teal">Neue Aufgabe</Type>
        </GlassButton>
      </Reveal>

      {/* Was man weiß und worüber man nachgedacht hat — mit dem Weg, es gleich
          hier festzuhalten. */}
      <Reveal delay={210}>
        <GlassPanel>
          <Kosten fuer={{ personId: person.id }} />
          {haushalt && <Seam marginVertical={Spacing.md} />}
          <LinkedNotes personId={person.id} onNavigate={() => {}} />
          {hasKey && <Seam marginVertical={Spacing.md} />}
          <LinkedChats personId={person.id} title={person.name} onNavigate={() => {}} />
        </GlassPanel>
      </Reveal>

      {bearbeiten && <PersonEditorSheet person={person} onClose={() => setBearbeiten(false)} />}
      {editorTask !== undefined && <TaskEditorSheet task={editorTask} defaultPersonId={person.id} onClose={() => setEditorTask(undefined)} />}
      {rescheduleTask && <RescheduleSheet task={rescheduleTask} onClose={() => setRescheduleTask(null)} />}
      {quickTask && (
        <TaskQuickSheet task={quickTask} onClose={() => setQuickTask(null)} onReschedule={() => setRescheduleTask(quickTask)} />
      )}
    </Screen>
  );
}
