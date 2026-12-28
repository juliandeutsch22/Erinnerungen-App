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
import { CalendarDays, ChevronLeft, ChevronRight, Mail, Pencil, Phone, Plus, UserRound } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DisclosureChevron } from '@/components/DisclosureChevron';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { LinkedChats } from '@/components/LinkedChats';
import { LinkedNotes } from '@/components/LinkedNotes';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { PersonEditorSheet } from '@/components/PersonEditorSheet';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { Type } from '@/components/Type';
import { Klapp, Zeile } from '@/components/Zeile';
import { useDeviceEvents } from '@/data/calendarQueries';
import { useEventPeople } from '@/data/eventPersonQueries';
import { usePeople } from '@/data/personQueries';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { addDays, formatDueDate, toDateStr } from '@/lib/dates';
import { hasCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { hapticSelect } from '@/lib/haptics';
import { isOpen, isWaiting, kuerzeErledigte, recentlyCompleted } from '@/lib/taskLogic';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';
import { oeffneMail } from '@/lib/mail';
import { naechsteVorkommen } from '@/lib/calendarLogic';
import { terminWeg } from '@/lib/verlassen';
import { zurueck } from '@/lib/zurueck';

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
  const wartend = useMemo(() => meine.filter((t) => isWaiting(t)), [meine]);
  const offen = useMemo(() => meine.filter((t) => isOpen(t) && !isWaiting(t)), [meine]);
  const erledigt = useMemo(() => recentlyCompleted(meine, today), [meine, today]);
  const [gezeigteErledigte, restErledigte] = useMemo(() => kuerzeErledigte(erledigt), [erledigt]);
  const [zeigeErledigt, setZeigeErledigt] = useState(false);
  // Termine: die Verknüpfung gehört uns, der Termin dem Gerätekalender.
  // Ein Monat zurück, ein Jahr voraus: der Zahnarzt in drei Monaten gehört hierher.
  const [calGranted, setCalGranted] = useState(kalenderOhneFrage);
  useEffect(() => {
    void hasCalendarPermission().then(setCalGranted);
  }, []);
  const { data: events } = useDeviceEvents(addDays(today, -30), addDays(today, 365), calGranted);
  const { data: eventLinks } = useEventPeople();
  const meineTermine = useMemo(() => {
    const ids = new Set((eventLinks ?? []).filter((l) => l.personId === id).map((l) => l.eventId));
    return naechsteVorkommen((events ?? []).filter((e) => ids.has(e.id)), today);
  }, [events, eventLinks, id, today]);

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

  const leer =
    wartend.length === 0 &&
    offen.length === 0 &&
    erledigt.length === 0 &&
    meineTermine.length === 0;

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
          <Type variant="title">{person.name}</Type>
        </View>
        {person.note && <Type variant="body" tone="text2" style={{ marginTop: Spacing.xs }}>{person.note}</Type>}

        {/* Nummer und E-Mail sind ANTIPPBAR — das ist der eigentliche Ertrag
            des Imports. „Angebot vom Dachdecker" wartet, man tippt den
            Person an, tippt die Nummer an, und telefoniert. Ohne das wäre
            eine gespeicherte Nummer nur Text zum Abschreiben. */}
        {(person.phone || person.email) && (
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
              {meineTermine.length > 0 && (
                <Zeile>
                  {(wartend.length > 0 || offen.length > 0) && <Seam marginVertical={Spacing.md} />}
                  <Type variant="eyebrow" tone="text3">Termine · {meineTermine.length}</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {meineTermine.map((e) => (
                      <PressableScale
                        key={e.key}
                        accessibilityLabel={`Termin „${e.title}" öffnen`}
                        onPress={() => router.push(terminWeg(e.id, toDateStr(e.start)))}
                        pressedScale={0.99}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.xs + 2 }}
                      >
                        <CalendarDays size={16} color={colors.text3} strokeWidth={2} />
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
                    ))}
                  </View>
                </Zeile>
              )}

              {/* Eingeklappt — bei einer langen Bekanntschaft ist das der
                  längste Abschnitt hier, und der uninteressanteste. */}
              {erledigt.length > 0 && (
                <Zeile>
                  <Seam marginVertical={Spacing.md} />
                  <PressableScale
                    accessibilityLabel={zeigeErledigt ? 'Erledigte ausblenden' : 'Erledigte anzeigen'}
                    onPress={() => {
                      hapticSelect();
                      setZeigeErledigt((v) => !v);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <Type variant="eyebrow" tone="text3">Erledigt · {erledigt.length}</Type>
                    <DisclosureChevron open={zeigeErledigt} color={colors.text3} />
                  </PressableScale>
                  <Klapp offen={zeigeErledigt}><View style={{ marginTop: Spacing.xs }}>
                      {gezeigteErledigte.map(renderRow)}
                      {restErledigte > 0 && (
                        <Type variant="caption" tone="text3" style={{ paddingTop: Spacing.sm }}>
                          {`… und ${restErledigte} weitere aus den letzten 30 Tagen — über die Suche zu finden`}
                        </Type>
                      )}
                    </View></Klapp>
                </Zeile>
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
