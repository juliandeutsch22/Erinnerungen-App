// liste/[id].tsx — Listen-Detail. `id` ist eine echte Liste oder eine
// Smart-Ansicht: 'geplant' (chronologisch gruppiert) / 'alle' (nach Liste).
// Offene zuerst (fällige oben), Erledigt-Sektion einklappbar (30-Tage-Fenster).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowUpDown, CalendarClock, CheckCheck, ChevronLeft, Pencil, Plus, RotateCcw, Share2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { GlassButton } from '@/components/GlassButton';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { GlassPanel } from '@/components/GlassPanel';
import { ListEditorSheet } from '@/components/ListEditorSheet';
import { Nachschub } from '@/components/Nachschub';
import { listIcon } from '@/components/listMeta';
import { PressableScale } from '@/components/PressableScale';
import { ProgressLine } from '@/components/ProgressLine';
import { ProjektAnhang } from '@/components/ProjektAnhang';
import { ReorderSheet } from '@/components/ReorderSheet';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { QuickAdd } from '@/components/QuickAdd';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { useZeileDraft } from '@/lib/zeileDraft';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { Type } from '@/components/Type';
import { useCompleteList, useCompleteTask, useLists, useReopenList, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { groupPlanned, isOpen, kuerzeErledigte, listProgress, listenGruppe, listenReihenfolge, projectDeadlineLabel, projectState, recentlyCompleted } from '@/lib/taskLogic';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { aufteilen, useNachschub } from '@/lib/nachschub';
import { shareText } from '@/lib/share';
import { listToShareText } from '@/lib/shareText';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { Spacing } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { Klapp, Zeile } from '@/components/Zeile';

// Das Listen-Symbol als eigene, MODULWEITE Komponente. Vorher stand
// `const ListIcon = listIcon(list.icon)` im Rendern — ein Komponententyp, der
// mit jedem Rendern neu bestimmt wird; React baut ihn dann jedes Mal neu auf
// statt ihn zu aktualisieren.
function ListenIcon({ icon, color }: { icon: string; color: string }) {
  // `createElement` statt `<Icon …>`: `listIcon` ist ein NACHSCHLAGEN in einer
  // festen Tabelle, kein Erzeugen — die Identität ist je Namen stabil. In
  // JSX-Schreibweise liest der Linter es trotzdem als „Komponente im Rendern
  // gebaut", weil er der Tabelle nicht folgen kann.
  return React.createElement(listIcon(icon), { size: 26, color, strokeWidth: 2.2 });
}

export default function ListeDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lists = useLists();
  const smart = id === 'geplant' || id === 'alle';
  const fehlt = useFehlt(smart || (lists.data ?? []).some((l) => l.id === id), lists);
  if (fehlt) return <NichtGefunden title="Diese Liste gibt es nicht mehr" body="Vielleicht liegt sie im Papierkorb — er steht unten bei den Listen." />;
  return <ListenInhalt key={id} />;
}

function ListenInhalt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const ton = useListenTon();
  const router = useRouter();
  // Der Fußraum muss die Home-Anzeige MITrechnen: die Zeile sitzt hier ohne
  // Tab-Bar direkt über dem unteren Rand.
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const completeList = useCompleteList();
  const reopenList = useReopenList();

  const [editorTask, setEditorTask] = useState<Task | null | undefined>(undefined);

  // „Neue Aufgabe" erbt, was in der EINEN Zeile steht (siehe „Heute").
  const zeileLeeren = useZeileDraft((s) => s.leeren);
  const [neuTitel, setNeuTitel] = useState('');
  const oeffneAufgabe = () => {
    setNeuTitel(useZeileDraft.getState().text.trim());
    setEditorTask(null);
  };
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);
  const [editList, setEditList] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showLater, setShowLater] = useState(false);
  const [showWaiting, setShowWaiting] = useState(false);
  const [showExpired, setShowExpired] = useState(false);
  const [reordering, setReordering] = useState(false);

  const today = useToday();
  const isSmartView = id === 'geplant' || id === 'alle';
  const list = useMemo(() => (lists ?? []).find((l) => l.id === id) ?? null, [lists, id]);
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);

  const scoped = useMemo(() => {
    const all = tasks ?? [];
    if (id === 'geplant') return all.filter((t) => t.dueDate !== null);
    if (id === 'alle') return all;
    return all.filter((t) => t.listId === id);
  }, [tasks, id]);

  // Die vier Gruppen in EINEM Durchgang, damit keine Aufgabe in zweien landet.
  // Die Rangfolge steht in `listenGruppe` (taskLogic) und ist dort begründet.
  // Schlummernde, verfallene und wartende Aufgaben verschwinden aus der
  // offenen Liste, aber NICHT aus der App: jede bekommt unten ihre eigene,
  // ruhige Gruppe.
  const { open, spaeter, verfallen, wartend } = useMemo(() => {
    const gruppen = { open: [] as Task[], spaeter: [] as Task[], verfallen: [] as Task[], wartend: [] as Task[] };
    for (const t of scoped) {
      if (t.deletedAt || !isOpen(t)) continue;
      const g = listenGruppe(t, today);
      if (g === 'verfallen') gruppen.verfallen.push(t);
      else if (g === 'warten') gruppen.wartend.push(t);
      else if (g === 'spaeter') gruppen.spaeter.push(t);
      else gruppen.open.push(t);
    }
    // Von Hand sortiert gilt genau das, sonst Fälliges zuerst (taskLogic).
    gruppen.open = listenReihenfolge(gruppen.open);
    gruppen.spaeter.sort((a, b) => (a.startDate! < b.startDate! ? -1 : 1));
    return gruppen;
  }, [scoped, today]);
  const completed = useMemo(() => recentlyCompleted(scoped, today), [scoped, today]);
  // In „Alle" werden aus 30 Tagen schnell dreistellige Zahlen — dann scrollt
  // man an hundert abgehakten Zeilen vorbei, um an das zu kommen, was darunter
  // steht. Gezeigt wird das Letzte; der Rest ist über die Suche erreichbar.
  const [gezeigteErledigte, restErledigte] = useMemo(() => kuerzeErledigte(completed), [completed]);
  const progress = useMemo(() => listProgress(scoped), [scoped]);
  const isProject = !!(list && (list.goal || list.deadline));
  // Ruht das Projekt (abgeschlossen oder alles erledigt), mahnt nichts mehr.
  const deadlineOverdue =
    !!list?.deadline && list.deadline < today && projectState(list, progress) === 'laeuft';
  const { zahl, mehr } = useNachschub(open.length);
  const plannedGroups = useMemo(() => {
    if (id !== 'geplant') return [];
    const alle = groupPlanned(open, today);
    const teile = aufteilen(zahl, ...alle.map((g) => g.tasks));
    return alle.map((g, i) => ({ ...g, tasks: teile[i] })).filter((g) => g.tasks.length > 0);
  }, [id, open, today, zahl]);

  const title = id === 'geplant' ? 'Geplant' : id === 'alle' ? 'Alle' : (list?.name ?? (lists ? 'Liste' : '\u00A0'));

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  const renderRow = (t: Task, showListName: boolean) => (
    <TaskRow
      key={t.id}
      task={t}
      today={today}
      list={showListName && t.listId !== 'default' ? listById.get(t.listId) : undefined}
      onToggle={toggle(t)}
      onPress={() => setEditorTask(t)}
      onReschedule={() => setRescheduleTask(t)}
      onLongPress={() => setQuickTask(t)}
    />
  );

  return (
    <View style={{ flex: 1 }}>
    <Screen withTabBar={false} mitZeile>
      <Reveal>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm }}>
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {/* Sortieren nur in echten Listen mit ≥ 2 offenen Aufgaben (Smart-Views
                haben eine feste chronologische Ordnung). */}
            {list && open.length > 1 && (
              <PressableScale accessibilityLabel="Reihenfolge sortieren" onPress={() => setReordering(true)} style={{ padding: Spacing.sm }}>
                <ArrowUpDown size={18} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            )}
            {list && (
              <PressableScale
                accessibilityLabel="Liste teilen"
                onPress={() => {
                  hapticSelect();
                  void shareText(listToShareText(list, scoped, today), list.name);
                }}
                style={{ padding: Spacing.sm }}
              >
                <Share2 size={18} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            )}
            {list && (
              <PressableScale accessibilityLabel="Liste bearbeiten" onPress={() => setEditList(true)} style={{ padding: Spacing.sm }}>
                <Pencil size={18} color={colors.text3} strokeWidth={2} />
              </PressableScale>
            )}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs }}>
          {list && <ListenIcon icon={list.icon} color={ton(list.color)} />}
          <Type variant="title" style={{ flexShrink: 1 }}>{title}</Type>
        </View>
        <Type variant="caption" tone="text3" style={{ marginTop: 2 }} tabular>
          {open.length === 1 ? '1 offene Aufgabe' : `${open.length} offene Aufgaben`}
        </Type>

        {/* Projekt-Block: Ziel, Fortschritt, Deadline (nur bei Ziel/Deadline). */}
        {isProject && list && (
          <View style={{ marginTop: Spacing.md, gap: Spacing.xs }}>
            {list.goal && <Type variant="body" tone="text2">{list.goal}</Type>}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Type variant="caption" tone="text3" tabular>
                {progress.total > 0 ? `${progress.done}/${progress.total} · ${Math.round(progress.ratio * 100)} %` : 'Noch keine Aufgaben'}
              </Type>
              {list.deadline && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <CalendarClock size={13} color={deadlineOverdue ? colors.danger : colors.text3} strokeWidth={2} />
                  <Type variant="caption" tone={deadlineOverdue ? 'danger' : 'text3'}>
                    {projectDeadlineLabel(list, progress, today)}
                  </Type>
                </View>
              )}
            </View>
            {progress.total > 0 && <ProgressLine ratio={progress.ratio} color={ton(list.color)} />}
            {/* Abschließen — ein Projekt darf zu Ende gehen. Danach ruht es:
                keine Deadline-Mahnung mehr, kein Punkt im Kalender. Bewusst
                eine Handlung des Nutzers, nicht automatisch bei 100 %: man
                fügt oft noch etwas hinzu. */}
            <PressableScale
              accessibilityLabel={list.completedAt ? 'Projekt wieder aufnehmen' : 'Projekt abschließen'}
              onPress={() => {
                hapticSuccess();
                if (list.completedAt) reopenList.mutate(list.id);
                else completeList.mutate(list.id);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.xs }}
            >
              {list.completedAt ? (
                <RotateCcw size={14} color={colors.text3} strokeWidth={2} />
              ) : (
                <CheckCheck size={14} color={colors.teal} strokeWidth={2} />
              )}
              <Type variant="label" tone={list.completedAt ? 'text3' : 'teal'}>
                {list.completedAt ? 'Wieder aufnehmen' : 'Projekt abschließen'}
              </Type>
            </PressableScale>
          </View>
        )}
      </Reveal>

      <Reveal delay={90}>
        <GlassPanel>
          {open.length === 0 ? (
            <Zeile><EmptyState title="Nichts offen" body="Alles erledigt — oder noch nichts geplant." /></Zeile>
          ) : id === 'geplant' ? (
            plannedGroups.map((g, gi) => (
              <Zeile key={g.key}>
                {gi > 0 && <Zeile><Seam marginVertical={Spacing.md} /></Zeile>}
                <Type variant="eyebrow" tone={g.key === 'ueberfaellig' ? 'danger' : g.key === 'heute' ? 'teal' : 'text3'}>{g.title}</Type>
                <View style={{ marginTop: Spacing.xs }}>{g.tasks.map((t) => renderRow(t, true))}</View>
              </Zeile>
            ))
          ) : (
            <View>{open.slice(0, zahl).map((t) => renderRow(t, isSmartView))}</View>
          )}
          <Nachschub mehr={mehr} />

          {/* Spaeter: schlummernde Aufgaben. Sie sind nicht weg, sie sind nur
              noch nicht dran — deshalb sichtbar, aber eingeklappt und leise. */}
          {spaeter.length > 0 && (
            <Zeile>
              <Seam marginVertical={Spacing.md} />
              <PressableScale
                accessibilityLabel={showLater ? 'Später ausblenden' : 'Später anzeigen'}
                onPress={() => {
                  hapticSelect();
                  setShowLater((v) => !v);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Type variant="eyebrow" tone="text3">Später · {spaeter.length}</Type>
                <DisclosureChevron open={showLater} color={colors.text3} />
              </PressableScale>
              <Klapp offen={showLater}><View style={{ marginTop: Spacing.xs }}>{spaeter.map((t) => renderRow(t, isSmartView))}</View></Klapp>
            </Zeile>
          )}

          {/* Warten auf: liegt bei anderen. Bleibt sichtbar, aber eingeklappt
              und ohne Farbe — es ist kein Versaeumnis. */}
          {wartend.length > 0 && (
            <Zeile>
              <Seam marginVertical={Spacing.md} />
              <PressableScale
                accessibilityLabel={showWaiting ? 'Warten auf ausblenden' : 'Warten auf anzeigen'}
                onPress={() => {
                  hapticSelect();
                  setShowWaiting((v) => !v);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Type variant="eyebrow" tone="text3">Warten auf · {wartend.length}</Type>
                <DisclosureChevron open={showWaiting} color={colors.text3} />
              </PressableScale>
              <Klapp offen={showWaiting}><View style={{ marginTop: Spacing.xs }}>{wartend.map((t) => renderRow(t, isSmartView))}</View></Klapp>
            </Zeile>
          )}

          {/* Anlass vorbei: nicht ueberfaellig, sondern gegenstandslos. Nur ein
              ruhiger Hinweis — weggeraeumt wird von Hand. */}
          {verfallen.length > 0 && (
            <Zeile>
              <Seam marginVertical={Spacing.md} />
              <PressableScale
                accessibilityLabel={showExpired ? 'Anlass vorbei ausblenden' : 'Anlass vorbei anzeigen'}
                onPress={() => {
                  hapticSelect();
                  setShowExpired((v) => !v);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Type variant="eyebrow" tone="text3">Anlass vorbei · {verfallen.length}</Type>
                <DisclosureChevron open={showExpired} color={colors.text3} />
              </PressableScale>
              <Klapp offen={showExpired}><View style={{ marginTop: Spacing.xs }}>{verfallen.map((t) => renderRow(t, isSmartView))}</View></Klapp>
            </Zeile>
          )}

          {/* Erledigt — einklappbar, automatisch nur die letzten 30 Tage. */}
          {completed.length > 0 && (
            <Zeile>
              <Seam marginVertical={Spacing.md} />
              <PressableScale
                accessibilityLabel={showCompleted ? 'Erledigte ausblenden' : 'Erledigte anzeigen'}
                onPress={() => {
                  hapticSelect();
                  setShowCompleted((v) => !v);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <Type variant="eyebrow" tone="text3">Erledigt · {completed.length}</Type>
                <DisclosureChevron open={showCompleted} color={colors.text3} />
              </PressableScale>
              <Klapp offen={showCompleted}><View style={{ marginTop: Spacing.xs }}>
                  {gezeigteErledigte.map((t) => renderRow(t, isSmartView))}
                  {/* Nicht verschweigen, sondern den Weg nennen. */}
                  {restErledigte > 0 && (
                    <Type variant="caption" tone="text3" style={{ paddingTop: Spacing.sm }}>
                      {`… und ${restErledigte} weitere aus den letzten 30 Tagen — über die Suche zu finden`}
                    </Type>
                  )}
                </View></Klapp>
            </Zeile>
          )}
        </GlassPanel>
      </Reveal>

      {/* SEKUNDÄR, nicht primär (§8.62). Bis v1.65 war das hier ein satter
          blauer Block über die volle Breite — das Lauteste auf dem Bildschirm,
          für einen NEBENweg: die EINE Zeile steht darunter und tut dasselbe.
          Ein Nebenweg, der schreit, während der Hauptweg flüstert, verkehrt
          die Rangfolge. Als ruhige Glas-Well sagt er „auch das geht". */}
      <Reveal delay={150}>
        <GlassButton variant="secondary" accessibilityLabel="Neue Aufgabe" onPress={oeffneAufgabe}>
          <Plus size={18} color={colors.teal} strokeWidth={2.4} />
          <Type variant="label" tone="teal">Neue Aufgabe</Type>
        </GlassButton>
      </Reveal>

      {/* Was sonst noch dazugehört: Notizen und Chats an DIESER Liste. Nur in
          echten Listen — die Smart-Views („Geplant", „Alle") sind Sichten auf
          Aufgaben, kein Ort, an dem etwas hängen könnte. */}
      {list && (
        <Reveal delay={210}>
          <ProjektAnhang listId={list.id} listName={list.name} />
        </Reveal>
      )}

      {editorTask !== undefined && (
        <TaskEditorSheet
          task={editorTask}
          defaultListId={list?.id}
          defaultDueDate={id === 'geplant' ? today : null}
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
      {editList && list && <ListEditorSheet list={list} onClose={() => setEditList(false)} />}
      {reordering && <ReorderSheet tasks={open} onClose={() => setReordering(false)} />}
    </Screen>
    {/* „Geplant" und „Alle" sind Sichten, keine Listen: dort legt die Zeile in
        der Standardliste an, „Geplant" ohne eigenes Datum auf heute. */}
    {list ? (
      <QuickAdd listId={list.id} ueberTabBar={false} />
    ) : (
      isSmartView && <QuickAdd basisDatum={id === 'geplant' ? today : undefined} ueberTabBar={false} />
    )}
    </View>
  );
}
