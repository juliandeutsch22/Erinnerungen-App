// filter.tsx — Smart-Filter: Aufgaben nach Tag / Flagge / Zeitraum kombinieren,
// Ergebnis live, und als benannten Filter speichern. Mit ?id=<filterId> wird ein
// gespeicherter Filter geladen.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Bookmark, BookmarkCheck, ChevronLeft, Flag, Trash2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { Chip } from '@/components/Chip';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { Nachschub } from '@/components/Nachschub';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { newId } from '@/data/types';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { useNachschub } from '@/lib/nachschub';
import { filterGrund, applyFilter, type FilterRange, tagCounts } from '@/lib/taskFilters';
import { webNoOutline } from '@/theme/layout';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';
import { rememberUndo } from '@/lib/undo';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';

const RANGES: { value: FilterRange; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'today', label: 'Heute' },
  { value: 'week', label: 'Diese Woche' },
  { value: 'overdue', label: 'Überfällig' },
  { value: 'undated', label: 'Ohne Datum' },
];

/** Der Satz zum Grund. Bewusst hier und nicht in `taskFilters`: das ist
 *  Sprache, keine Ableitung — und die Sprache gehört zum Bildschirm. */
function leerText(grund: ReturnType<typeof filterGrund>): string {
  if (grund.art === 'keine-aufgaben') return 'Es gibt noch gar keine Aufgaben — ein Filter kann nichts finden, was nicht da ist.';
  if (grund.art === 'zusammen') return 'Die Kriterien zusammen lassen nichts übrig. Nimm eines davon zurück.';
  switch (grund.feld) {
    case 'tags':
      return 'Keine Aufgabe trägt alle diese Tags. Ohne sie gäbe es Treffer.';
    case 'flagged':
      return 'Keine der Aufgaben ist geflaggt. Ohne die Flagge gäbe es Treffer.';
    case 'range':
      return 'In diesem Zeitraum liegt nichts. Über alle Zeiträume gäbe es Treffer.';
    case 'erledigte':
      return 'Alles davon ist schon erledigt — nimm „Erledigte" dazu, dann siehst du es.';
  }
}

export default function FilterScreen() {
  // `id` öffnet einen gespeicherten Filter; `tag` öffnet eine Ad-hoc-Ansicht
  // für genau diesen Tag (Sprung aus einer Aufgabenzeile).
  const { id, tag } = useLocalSearchParams<{ id?: string; tag?: string }>();
  const colors = useColors();
  const router = useRouter();
  const today = useToday();

  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const savedFilters = useSettings((s) => s.savedFilters);
  const addSavedFilter = useSettings((s) => s.addSavedFilter);
  const updateSavedFilter = useSettings((s) => s.updateSavedFilter);
  const removeSavedFilter = useSettings((s) => s.removeSavedFilter);
  const setSavedFilters = useSettings((s) => s.setSavedFilters);

  const saved = savedFilters.find((f) => f.id === id);
  const [tags, setTags] = useState<string[]>(saved?.tags ?? (tag ? [tag] : []));
  const [flagged, setFlagged] = useState(saved?.flagged ?? false);
  const [range, setRange] = useState<FilterRange>(saved?.range ?? 'all');
  const [includeCompleted, setIncludeCompleted] = useState(saved?.includeCompleted ?? false);
  const [naming, setNaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(saved?.name ?? '');

  const [editorTask, setEditorTask] = useState<Task | null>(null);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);

  // Gemerkt, damit die Kennung stabil bleibt — sonst waere `criteria` bei
  // jedem Rendern ein neues Objekt und die Abhaengigkeit unten wertlos.
  const criteria = useMemo(() => ({ tags, flagged, range, includeCompleted }), [tags, flagged, range, includeCompleted]);
  const results = useMemo(() => applyFilter(tasks ?? [], criteria, today), [tasks, criteria, today]);
  const { zahl, mehr } = useNachschub(results.length);
  const allTags = useMemo(() => tagCounts(tasks ?? []), [tasks]);
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);

  const geaendert =
    !!saved &&
    (saved.flagged !== flagged ||
      saved.range !== range ||
      saved.includeCompleted !== includeCompleted ||
      [...saved.tags].sort().join('\n') !== [...tags].sort().join('\n'));

  const isActive = tags.length > 0 || flagged || range !== 'all' || includeCompleted;

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  const saveFilter = () => {
    const name = nameDraft.trim();
    if (!name) return;
    if (saved) updateSavedFilter(saved.id, { name });
    else {
      const neu = newId();
      addSavedFilter({ id: neu, name, tags, flagged, range, includeCompleted });
      // Ab hier IST das der gespeicherte Filter — sonst legte ein zweiter Tipp
      // denselben noch einmal an.
      router.setParams({ id: neu });
    }
    hapticSuccess();
    setNaming(false);
  };

  return (
    // Tastatur-Insets: das „Name des Filters"-Feld liegt unter den Kriterien —
    // bei offener Tastatur muss es sichtbar bleiben (scrollt automatisch mit).
    <Screen withTabBar={false} automaticallyAdjustKeyboardInsets>
      <Reveal>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm }}>
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          {saved && (
            <PressableScale
              accessibilityLabel="Filter löschen"
              onPress={() => {
                const vorher = savedFilters;
                removeSavedFilter(saved.id);
                rememberUndo('Filter gelöscht', () => setSavedFilters(vorher));
                zurueck(router);
              }}
              style={{ padding: Spacing.sm }}
            >
              <Trash2 size={18} color={colors.text3} strokeWidth={2} />
            </PressableScale>
          )}
        </View>
        <Type variant="title" style={{ marginTop: Spacing.xs }}>{saved?.name ?? 'Filter'}</Type>
        <Type variant="caption" tone="text3" style={{ marginTop: 2 }} tabular>
          {results.length === 1 ? '1 Treffer' : `${results.length} Treffer`}
        </Type>
      </Reveal>

      {/* Kriterien */}
      <Reveal delay={70}>
        <GlassPanel>
          <Type variant="label" tone="text2">Zeitraum</Type>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm }}>
            {RANGES.map((r) => (
              <Chip key={r.value} label={r.label} active={range === r.value} onPress={() => setRange(r.value)} />
            ))}
          </View>

          {allTags.length > 0 && (
            <>
              <Seam />
              <Type variant="label" tone="text2">Tags</Type>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm }}>
                {allTags.map(({ tag, count }) => (
                  <Chip
                    key={tag}
                    label={`#${tag} · ${count}`}
                    active={tags.includes(tag)}
                    onPress={() => setTags((prev) => (prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag]))}
                  />
                ))}
              </View>
            </>
          )}

          <Seam />
          <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }}>
            <Chip label="Nur Flagge" icon={Flag} active={flagged} onPress={() => setFlagged((v) => !v)} />
            <Chip label="Erledigte zeigen" active={includeCompleted} onPress={() => setIncludeCompleted((v) => !v)} />
          </View>

          {/* Speichern */}
          {(!saved || naming) && (
            <>
              <Seam />
              {naming ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                  <TextInput
                    value={nameDraft}
                    onChangeText={setNameDraft}
                    placeholder="Name des Filters"
                    placeholderTextColor={colors.text3}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={saveFilter}
                    accessibilityLabel="Name des Filters"
                    style={[{ flex: 1, fontSize: T.md, color: colors.text, borderBottomWidth: 1, borderColor: colors.border2, paddingVertical: Spacing.xs }, webNoOutline]}
                  />
                  <GlassButton size="sm" accessibilityLabel="Filter sichern" onPress={saveFilter} disabled={!nameDraft.trim()}>
                    <Type variant="label" tone="auf">Sichern</Type>
                  </GlassButton>
                </View>
              ) : (
                <PressableScale
                  accessibilityLabel="Als Filter speichern"
                  onPress={() => {
                    if (!isActive) return;
                    hapticSelect();
                    setNaming(true);
                  }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, opacity: isActive ? 1 : 0.4 }}
                >
                  <Bookmark size={18} color={colors.teal} strokeWidth={2} />
                  <Type variant="label" tone="teal">Als Filter speichern</Type>
                </PressableScale>
              )}
            </>
          )}
          {saved && !naming && (
            <>
              <Seam />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.lg }}>
                {geaendert ? (
                  <PressableScale
                    accessibilityLabel="Änderungen am Filter sichern"
                    onPress={() => {
                      hapticSuccess();
                      updateSavedFilter(saved.id, criteria);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 36 }}
                  >
                    <Bookmark size={18} color={colors.teal} strokeWidth={2} />
                    <Type variant="label" tone="teal">Änderungen sichern</Type>
                  </PressableScale>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 36 }}>
                    <BookmarkCheck size={18} color={colors.teal} strokeWidth={2} />
                    <Type variant="label" tone="text3">Gespeicherter Filter</Type>
                  </View>
                )}
                <PressableScale
                  accessibilityLabel="Filter umbenennen"
                  onPress={() => {
                    hapticSelect();
                    setNameDraft(saved.name);
                    setNaming(true);
                  }}
                  style={{ minHeight: 36, justifyContent: 'center' }}
                >
                  <Type variant="label" tone="teal">Umbenennen</Type>
                </PressableScale>
              </View>
            </>
          )}
        </GlassPanel>
      </Reveal>

      {/* Ergebnis */}
      <Reveal delay={130} ruhig>
        <GlassPanel>
          {results.length === 0 ? (
            <EmptyState title="Keine Treffer" body={leerText(filterGrund(tasks ?? [], criteria, today))} />
          ) : (
            <View>
              {results.slice(0, zahl).map((t) => (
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
              ))}
              <Nachschub mehr={mehr} />
            </View>
          )}
        </GlassPanel>
      </Reveal>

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
  );
}
