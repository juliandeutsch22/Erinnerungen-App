// listen.tsx — Grid aus Glass-Karten (Icon, Name, offene Anzahl); Tap = Liste,
// Long-Press = bearbeiten; „Neue Liste" ist dieselbe Karte, nur leer.
// JEDE Kachel hier ist gleich gebaut: nacktes Zeichen auf der Platte, Zahl
// rechts, Beschriftung darunter — getoente Flaechen bedeuten in dieser App
// „aktiv" und haben unter einem Symbol nichts verloren (siehe unten).
// Zuerst die Ansichten über alle Listen (Geplant, Alle, Warten auf), dann die Listen.
// Darunter Filter und Personen als `Marke`: Wege, keine Behälter.
import { useRouter } from 'expo-router';
import { CalendarClock, CalendarDays, Filter as FilterIcon, Layers, type LucideIcon, PauseCircle, Plus, SlidersHorizontal, UserRound, Users, Wallet } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { MONTHS } from '@/components/calendar/monthMatrix';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { Glass } from '@/components/Glass';
import { GlassPanel } from '@/components/GlassPanel';
import { NeuLink } from '@/components/NeuKnopf';
import { PapierkorbZeile } from '@/components/PapierkorbZeile';
import { PersonEditorSheet } from '@/components/PersonEditorSheet';
import { ListEditorSheet } from '@/components/ListEditorSheet';
import { listIcon } from '@/components/listMeta';
import { PressableScale } from '@/components/PressableScale';
import { ProgressLine } from '@/components/ProgressLine';
import { Reveal } from '@/components/Reveal';
import { QuickAdd } from '@/components/QuickAdd';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { Type } from '@/components/Type';
import { Klapp, Zeile } from '@/components/Zeile';
import {
  useDeleteListForever,
  useDeleteTaskForever,
  useLists,
  useRestoreList,
  useRestoreTask,
  useTasks,
  useTrashedLists,
  useTrashedTasks,
} from '@/data/queries';
import { useBuchungen } from '@/data/haushaltQueries';
import type { List, Person, Task } from '@/data/types';
import { alleVorkommen, bilanz, euro, monatVon } from '@/lib/haushalt';
import { applyFilter } from '@/lib/taskFilters';
import { addDays, formatDueDate, toDateStr } from '@/lib/dates';
import { usePeople, usePersonenLast } from '@/data/personQueries';
import { ordnePersonen } from '@/lib/personen';
import { isCurrent, isOpen, listProgress, projectDeadlineLabel, projectState, waitingTasks } from '@/lib/taskLogic';
import { hapticSelect } from '@/lib/haptics';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

/** So viele Personen stehen im Listen-Tab; der Rest liegt hinter „Alle Personen“. */
const PERSONEN_KURZ = 8;

export default function ListenScreen() {
  const colors = useColors();
  const ton = useListenTon();
  const router = useRouter();
  const { data: lists } = useLists();
  const { data: tasks } = useTasks();

  // undefined = Sheet zu, null = neue Liste, List = bearbeiten.
  const [editorList, setEditorList] = useState<List | null | undefined>(undefined);
  // undefined = Sheet zu, null = neuer Person, Person = bearbeiten.
  const [editorPerson, setEditorPerson] = useState<Person | null | undefined>(undefined);
  const savedFilters = useSettings((s) => s.savedFilters);
  const haushalt = useSettings((s) => s.haushalt);
  const today = useToday();

  const openByList = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks ?? []) {
      // Schlummerndes und Verfallenes zaehlt nicht mit - es ist da, aber nicht jetzt.
      if (isOpen(t) && isCurrent(t, today)) map.set(t.listId, (map.get(t.listId) ?? 0) + 1);
    }
    return map;
    // `today` MUSS mit hinein: die Zaehlung haengt an der Lebensspanne. Ohne
    // das blieben die Zahlen stehen, wenn die App ueber Mitternacht offen ist.
  }, [tasks, today]);
  const progressByList = useMemo(() => {
    const byList = new Map<string, Task[]>();
    for (const t of tasks ?? []) {
      const arr = byList.get(t.listId) ?? [];
      arr.push(t);
      byList.set(t.listId, arr);
    }
    const map = new Map<string, { done: number; total: number; ratio: number }>();
    for (const [id, arr] of byList) map.set(id, listProgress(arr));
    return map;
  }, [tasks]);
  // Personen und Wartendes — beides zaehlt bewusst NICHT in die offenen
  // Aufgaben oben hinein: was bei anderen liegt, ist keine Zahl, die man
  // abarbeitet.
  const { data: people } = usePeople();
  const wartend = useMemo(() => waitingTasks(tasks ?? []), [tasks]);
  const personenLast = usePersonenLast();
  // Erst die, bei denen etwas liegt — der Abschnitt beantwortet „was liegt bei
  // wem?", und wer nichts offen hat, ist darauf keine Antwort. Gekürzt wird
  // danach.
  const gezeigtePersonen = useMemo(
    () =>
      ordnePersonen(people ?? [], personenLast).slice(0, PERSONEN_KURZ),
    [people, personenLast],
  );
  const restPersonen = (people ?? []).length - gezeigtePersonen.length;
  const openTotal = useMemo(() => (tasks ?? []).filter((t) => isOpen(t) && isCurrent(t, today)).length, [tasks, today]);
  const openPlanned = useMemo(() => (tasks ?? []).filter((t) => isOpen(t) && isCurrent(t, today) && t.dueDate !== null).length, [tasks, today]);

  return (
    <View style={{ flex: 1 }}>
    <Screen mitZeile>
      <Reveal>
        <View style={{ gap: Spacing.xs }}>
          <Type variant="title">Listen</Type>
          {/* Ruhige Zähl-Zeile — dieselbe Stimme wie die Tages-Bilanz auf Heute. */}
          <Type variant="caption" tone="text3" tabular>
            {openTotal === 1 ? '1 offene Aufgabe' : `${openTotal} offene Aufgaben`}
            {` · ${(lists ?? []).length} ${(lists ?? []).length === 1 ? 'Liste' : 'Listen'}`}
          </Type>
        </View>
      </Reveal>

      {/* Smart-Ansichten */}
      <Reveal delay={60}>
        <View style={{ flexDirection: 'row', gap: Spacing.md }}>
          <SmartCard
            title="Geplant"
            count={openPlanned}
            icon={<CalendarDays size={20} color={colors.teal} strokeWidth={2} />}
            onPress={() => router.push('/liste/geplant')}
          />
          <SmartCard
            title="Alle"
            count={openTotal}
            icon={<Layers size={20} color={colors.teal} strokeWidth={2} />}
            onPress={() => router.push('/liste/alle')}
          />
          {/* Zählt bewusst nicht in „Alle“ hinein: es liegt bei anderen. */}
          <SmartCard
            title="Warten auf"
            count={wartend.length}
            icon={<PauseCircle size={20} color={colors.teal} strokeWidth={2} />}
            onPress={() => router.push('/liste/warten')}
          />
        </View>
      </Reveal>

      {haushalt && (
        <Reveal delay={75}>
          <HaushaltKarte />
        </Reveal>
      )}

      {/* Listen-Grid */}
      <Reveal delay={90}>
        {/* Halbe Breite über Innenabstand: so bleibt auch eine einzelne Karte halb. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -Spacing.md / 2 }}>
          {(lists ?? []).map((l) => {
            const Icon = listIcon(l.icon);
            const isProject = !!(l.goal || l.deadline);
            const prog = progressByList.get(l.id);
            // Ein ruhendes Projekt ist nie überfällig — zentrale Regel, siehe taskLogic.
            const deadlineOverdue = !!l.deadline && l.deadline < today && projectState(l, prog ?? { done: 0, total: 0 }) === 'laeuft';
            return (
              <PressableScale
                key={l.id}
                accessibilityLabel={`Liste ${l.name} öffnen`}
                onPress={() => router.push(`/liste/${l.id}`)}
                onLongPress={() => {
                  hapticSelect();
                  setEditorList(l);
                }}
                style={{ width: '50%', padding: Spacing.md / 2 }}
              >
                <Glass variant="card" contentStyle={{ padding: Spacing.md, gap: Spacing.xs }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    {/* Das Symbol trägt die Listenfarbe selbst. Eine getönte Fläche
                        dahinter hieße in dieser App „gewählt". */}
                    <Icon size={20} color={ton(l.color)} strokeWidth={2} />
                    <Type variant="heading" tabular tone="text2">{openByList.get(l.id) ?? 0}</Type>
                  </View>
                  <Type variant="label" numberOfLines={1}>{l.name}</Type>
                  {/* Projekt: dünne Fortschrittslinie + Deadline-Hinweis. */}
                  {isProject && (
                    <View style={{ gap: 4 }}>
                      {/* Nur zeigen, wenn die Linie etwas SAGT: bei 0 % ist noch
                          nichts geschehen, bei 100 % steht „Alles erledigt"
                          ohnehin darunter — ein voller Balken wiederholt es nur
                          und ist der lauteste Fleck des Bildschirms. */}
                      {prog && prog.total > 0 && prog.ratio > 0 && prog.ratio < 1 && (
                        <ProgressLine ratio={prog.ratio} color={ton(l.color)} />
                      )}
                      {l.deadline && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <CalendarClock size={11} color={deadlineOverdue ? colors.danger : colors.text3} strokeWidth={2} />
                          <Type variant="caption" tone={deadlineOverdue ? 'danger' : 'text3'} numberOfLines={1}>
                            {projectDeadlineLabel(l, prog ?? { done: 0, total: 0 }, today)}
                          </Type>
                        </View>
                      )}
                    </View>
                  )}
                </Glass>
              </PressableScale>
            );
          })}

          {/* „Neue Liste" — dieselbe Kachel, nur ohne Zahl. */}
          <PressableScale
            accessibilityLabel="Neue Liste anlegen"
            onPress={() => setEditorList(null)}
            style={{ width: '50%', padding: Spacing.md / 2 }}
          >
            <Glass variant="card" contentStyle={{ padding: Spacing.md, gap: Spacing.xs }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                {/* Teal, wie JEDES „lege etwas an" in dieser App. Eine Spur
                    größer als die Listen-Symbole: das Plus sind zwei Striche
                    ohne Umriss und wirkt bei gleicher Zahl kleiner. */}
                <Plus size={22} color={colors.teal} strokeWidth={2.2} />
              </View>
              {/* Text3, weil die Zeile im NAMENS-Feld sitzt und dort noch kein
                  Name steht. */}
              <Type variant="label" tone="text3" numberOfLines={1}>Neue Liste</Type>
            </Glass>
          </PressableScale>
        </View>
      </Reveal>

      {/* Filter — gespeicherte Smart-Ansichten + neuer Filter. */}
      <Reveal delay={120}>
        <View style={{ gap: Spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Type variant="eyebrow" tone="text3">Filter</Type>
            {/* Gehört zum ABSCHNITT „Filter", nicht zum Bildschirm — deshalb
                ein Link neben der Eyebrow und kein Plus in der Kopfzeile. */}
            <NeuLink label="Neuer Filter" icon={SlidersHorizontal} onPress={() => router.push('/filter')} />
          </View>
          {savedFilters.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {savedFilters.map((f) => {
                const count = applyFilter(tasks ?? [], f, today).length;
                return (
                  <Marke key={f.id} Icon={FilterIcon} name={f.name} zahl={count} label={`Filter ${f.name} öffnen`} onPress={() => router.push(`/filter?id=${f.id}`)} />
                );
              })}
            </View>
          )}
        </View>
      </Reveal>

      {/* Personen — „was liegt bei wem?“. Steht immer da, auch ohne Personen: sonst
          gäbe es außerhalb einer Aufgabe keinen Weg, eine anzulegen. */}
      <Reveal delay={140}>
        <View style={{ gap: Spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Type variant="eyebrow" tone="text3">Personen</Type>
            <NeuLink label="Neue Person" icon={UserRound} onPress={() => setEditorPerson(null)} />
          </View>
          {gezeigtePersonen.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
              {gezeigtePersonen.map((p) => {
                const { wartend: w = 0, offen = 0 } = personenLast.get(p.id) ?? {};
                return (
                  <Marke
                    key={p.id}
                    Icon={UserRound}
                    name={p.name}
                    // Was bei ihr liegt, geht vor; sonst, was man selbst mit ihr vorhat.
                    zahl={w > 0 ? `${w} wartet` : offen > 0 ? `${offen} offen` : undefined}
                    label={`Alles zu ${p.name} ansehen`}
                    onPress={() => router.push(`/person/${p.id}`)}
                    onLongPress={() => {
                      hapticSelect();
                      setEditorPerson(p);
                    }}
                  />
                );
              })}
              {restPersonen > 0 && (
                <Marke Icon={Users} name="Alle Personen" zahl={(people ?? []).length} label="Alle Personen ansehen" onPress={() => router.push('/personen')} />
              )}
            </View>
          )}
        </View>
      </Reveal>

      <TrashSection />

      {editorList !== undefined && <ListEditorSheet list={editorList} onClose={() => setEditorList(undefined)} />}
      {editorPerson !== undefined && (
        <PersonEditorSheet person={editorPerson} onClose={() => setEditorPerson(undefined)} />
      )}
    </Screen>
    <QuickAdd />
    </View>
  );
}

/** Das Haushaltsbuch über die ganze Breite: kein Zähler, sondern der Stand des Monats. */
function HaushaltKarte() {
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const { data } = useBuchungen();
  const { aus, ein } = useMemo(() => {
    const { von } = monatVon(today);
    return bilanz(alleVorkommen(data ?? [], von, today));
  }, [data, today]);
  return (
    <PressableScale accessibilityLabel="Haushaltsbuch öffnen" onPress={() => router.push('/haushalt')} pressedScale={0.99}>
      <Glass variant="card" contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md }}>
        <Wallet size={20} color={colors.teal} strokeWidth={2} />
        <Type variant="label" style={{ flex: 1 }}>Haushaltsbuch</Type>
        <Type variant="caption" tone="text2" tabular numberOfLines={1} style={{ flexShrink: 1 }}>
          {aus > 0 || ein > 0 ? `${euro(aus, true)} im ${MONTHS[Number(today.slice(5, 7)) - 1]}` : 'Noch leer'}
        </Type>
      </Glass>
    </PressableScale>
  );
}

function SmartCard({ title, count, icon, onPress }: { title: string; count: number; icon: React.ReactNode; onPress: () => void }) {
  return (
    <PressableScale accessibilityLabel={`${title} öffnen`} onPress={onPress} style={{ flex: 1 }}>
      <Glass variant="card" contentStyle={{ padding: Spacing.md, gap: Spacing.xs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {icon}
          <Type variant="heading" tabular tone="text2">{count}</Type>
        </View>
        <Type variant="label" numberOfLines={1}>{title}</Type>
      </Glass>
    </PressableScale>
  );
}

/** Ein Filter oder eine Person: klein und antippbar, mit leiser Zahl dahinter. */
function Marke({ Icon, name, zahl, label, onPress, onLongPress }: { Icon: LucideIcon; name: string; zahl?: number | string; label: string; onPress: () => void; onLongPress?: () => void }) {
  const colors = useColors();
  return (
    <PressableScale
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, maxWidth: '100%', minHeight: 40, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md, borderRadius: R.md, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border2 }}
    >
      <Icon size={14} color={colors.teal} strokeWidth={2} />
      <Type variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{name}</Type>
      {zahl !== undefined && <Type variant="caption" tone="text3" tabular>{zahl}</Type>}
    </PressableScale>
  );
}

/** Papierkorb: kürzlich gelöschte Listen & Aufgaben (30 Tage, wie Notizen/Chats).
 *  Tippen stellt wieder her; Swipe links löscht endgültig. Aufgaben, die MIT
 *  einer Liste gelöscht wurden, hängen an der Liste und erscheinen hier nicht. */
function TrashSection() {
  const colors = useColors();
  const today = useToday();
  const { data: trashedTasks } = useTrashedTasks();
  const { data: trashedLists } = useTrashedLists();
  const restoreTask = useRestoreTask();
  const restoreList = useRestoreList();
  const deleteTaskForever = useDeleteTaskForever();
  const deleteListForever = useDeleteListForever();
  const [show, setShow] = useState(false);

  // Nach 30 Tagen still endgültig entsorgen (Muster aus Notizen/Chats).
  const cutoff = addDays(today, -30);
  const purged = useRef(false);
  useEffect(() => {
    if (purged.current || !trashedTasks || !trashedLists) return;
    const expiredTasks = trashedTasks.filter((t) => t.deletedAt && toDateStr(new Date(t.deletedAt)) < cutoff);
    const expiredLists = trashedLists.filter((l) => l.deletedAt && toDateStr(new Date(l.deletedAt)) < cutoff);
    if (expiredTasks.length === 0 && expiredLists.length === 0) return;
    purged.current = true;
    for (const t of expiredTasks) deleteTaskForever.mutate(t.id);
    for (const l of expiredLists) deleteListForever.mutate(l.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trashedTasks, trashedLists, cutoff]);

  const count = (trashedLists?.length ?? 0) + (trashedTasks?.length ?? 0);
  if (count === 0) return null;

  return (
    <Reveal delay={160}>
      <GlassPanel>
        <PressableScale
          accessibilityLabel={show ? 'Zuletzt gelöschte ausblenden' : 'Zuletzt gelöschte anzeigen'}
          onPress={() => {
            hapticSelect();
            setShow((v) => !v);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
        >
          <Type variant="eyebrow" tone="text3">Zuletzt gelöscht · {count}</Type>
          <DisclosureChevron open={show} color={colors.text3} />
        </PressableScale>
        <Klapp offen={show}><View style={{ marginTop: Spacing.xs }}>
            <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.xs }}>
              Tippen stellt wieder her · nach 30 Tagen endgültig gelöscht.
            </Type>
            {(trashedLists ?? []).map((l) => (
              <Zeile key={l.id}>
                <PapierkorbZeile
                  title={l.name}
                  sub={`Liste · Gelöscht: ${l.deletedAt ? formatDueDate(toDateStr(new Date(l.deletedAt)), today) : ''}`}
                  onRestore={() => restoreList.mutate(l)}
                  onDeleteForever={() => deleteListForever.mutate(l.id)}
                />
              </Zeile>
            ))}
            {(trashedTasks ?? []).map((t) => (
              <Zeile key={t.id}>
                <PapierkorbZeile
                  title={t.title}
                  sub={`Gelöscht: ${t.deletedAt ? formatDueDate(toDateStr(new Date(t.deletedAt)), today) : ''}`}
                  onRestore={() => restoreTask.mutate(t.id)}
                  onDeleteForever={() => deleteTaskForever.mutate(t.id)}
                />
              </Zeile>
            ))}
          </View></Klapp>
      </GlassPanel>
    </Reveal>
  );
}
