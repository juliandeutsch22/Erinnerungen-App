// tag/[tag].tsx — alles mit einem Tag an einem Ort: Aufgaben und Notizen. Von hier
// lässt er sich überall zugleich umbenennen oder entfernen.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, FolderSearch, Hash, MoreHorizontal, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { GlassButton } from '@/components/GlassButton';
import { GlassPanel } from '@/components/GlassPanel';
import { InsetField } from '@/components/InsetField';
import { Nachschub } from '@/components/Nachschub';
import { NeuKnopf, ScreenKopf } from '@/components/NeuKnopf';
import { AnsichtSheet, AuswahlLeiste, NotizListe, useNeueNotiz } from '@/components/notiz/NotizListe';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { AktionsZeile } from '@/components/SheetParts';
import { EmptyState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Zeile } from '@/components/Zeile';
import { useCreateFolder, useFolders } from '@/data/folderQueries';
import { useNotes } from '@/data/noteQueries';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import { useTagAendern } from '@/data/tagQueries';
import { normalizeTag, type Task } from '@/data/types';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { useNachschub } from '@/lib/nachschub';
import { notizTags } from '@/lib/tags';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export default function TagScreen() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const { data: notes } = useNotes();
  const { data: folders } = useFolders();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const createFolder = useCreateFolder();
  const aendern = useTagAendern();
  const neueNotiz = useNeueNotiz();

  const [fenster, setFenster] = useState<'ansicht' | 'umbenennen' | null>(null);
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null);
  const [editorTask, setEditorTask] = useState<Task | null>(null);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);

  const meineNotizen = useMemo(() => (notes ?? []).filter((n) => n.deletedAt === null && notizTags(n).includes(tag)), [notes, tag]);
  const meineAufgaben = useMemo(
    () => (tasks ?? []).filter((t) => t.tags?.includes(tag)).sort((a, b) => Number(a.completedAt !== null) - Number(b.completedAt !== null) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9')),
    [tasks, tag],
  );
  const { zahl, mehr } = useNachschub(meineAufgaben.length);
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);
  const nichts = meineNotizen.length === 0 && meineAufgaben.length === 0;
  // Den Sammelordner dazu gibt es schon?
  const sammelt = (folders ?? []).find((f) => f.smart?.tags?.length === 1 && f.smart.tags[0] === tag);

  return (
    <View style={{ flex: 1 }}>
      <Screen withTabBar={false}>
        <Reveal>
          <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <ScreenKopf
            titel={<Type variant="title" numberOfLines={1} style={{ flex: 1 }}>#{tag}</Type>}
            unter={
              <Type variant="caption" tone="text3" tabular style={{ marginTop: Spacing.xs }}>
                {`${meineAufgaben.length === 1 ? '1 Aufgabe' : `${meineAufgaben.length} Aufgaben`} · ${meineNotizen.length === 1 ? '1 Notiz' : `${meineNotizen.length} Notizen`}`}
              </Type>
            }
            aktionen={
              <>
                <PressableScale accessibilityLabel="Ansicht und Tag" onPress={() => { hapticSelect(); setFenster('ansicht'); }} style={{ padding: Spacing.sm }}>
                  <MoreHorizontal size={20} color={colors.text3} strokeWidth={2} />
                </PressableScale>
                <NeuKnopf label="Neue Notiz mit diesem Tag" onPress={() => neueNotiz({ body: `\n\n#${tag}` })} />
              </>
            }
          />
        </Reveal>

        {nichts && (
          <GlassPanel>
            <EmptyState icon={<Hash size={20} color={colors.teal} strokeWidth={2} />} title="Nichts mit diesem Tag" body={`Schreib #${tag} in eine Notiz oder gib es einer Aufgabe mit.`} />
          </GlassPanel>
        )}
        {meineAufgaben.length > 0 && (
          <Reveal delay={60}>
            <GlassPanel>
              <Type variant="eyebrow" tone="text3">Aufgaben</Type>
              <View style={{ marginTop: Spacing.xs }}>
                {meineAufgaben.slice(0, zahl).map((t) => (
                  <Zeile key={t.id}>
                    <TaskRow
                      task={t}
                      today={today}
                      list={t.listId !== 'default' ? listById.get(t.listId) : undefined}
                      onToggle={(an) => (an ? complete.mutate(t) : reopen.mutate(t.id))}
                      onPress={() => setEditorTask(t)}
                      onReschedule={() => setRescheduleTask(t)}
                      onLongPress={() => setQuickTask(t)}
                    />
                  </Zeile>
                ))}
                <Nachschub mehr={mehr} />
              </View>
            </GlassPanel>
          </Reveal>
        )}
        {meineNotizen.length > 0 && (
          <Reveal delay={90}>
            <GlassPanel>
              <NotizListe notes={meineNotizen} mitOrdner auswahl={auswahl} onAuswahl={setAuswahl} />
            </GlassPanel>
          </Reveal>
        )}
      </Screen>
      {auswahl && <AuswahlLeiste notes={meineNotizen} auswahl={auswahl} onAuswahl={setAuswahl} ueberTabBar={false} />}

      {editorTask && <TaskEditorSheet task={editorTask} onClose={() => setEditorTask(null)} />}
      {rescheduleTask && <RescheduleSheet task={rescheduleTask} onClose={() => setRescheduleTask(null)} />}
      {quickTask && (
        <TaskQuickSheet
          task={quickTask}
          onClose={() => setQuickTask(null)}
          onReschedule={() => {
            setRescheduleTask(quickTask);
            setQuickTask(null);
          }}
        />
      )}
      {fenster === 'ansicht' && (
        <AnsichtSheet titel={`#${tag}`} onClose={() => setFenster(null)} onAuswaehlen={meineNotizen.length > 0 ? () => setAuswahl(new Set()) : undefined}>
          <AktionsZeile Icon={Pencil} label="Überall umbenennen" onPress={() => setFenster('umbenennen')} />
          <AktionsZeile
            Icon={FolderSearch}
            label={sammelt ? `Ordner „${sammelt.name}“ öffnen` : 'Als intelligenten Ordner sichern'}
            onPress={() => {
              setFenster(null);
              if (sammelt) return router.push(`/ordner/${sammelt.id}`);
              createFolder.mutate({ name: tag, smart: { alle: true, tags: [tag] } }, { onSuccess: (f) => router.push(`/ordner/${f.id}`) });
            }}
          />
          {meineAufgaben.length > 0 && (
            <AktionsZeile Icon={SlidersHorizontal} label="Aufgaben weiter filtern" onPress={() => { setFenster(null); router.push(`/filter?tag=${encodeURIComponent(tag)}`); }} />
          )}
          <AktionsZeile
            Icon={Trash2}
            label="Tag überall entfernen"
            gefahr
            onPress={() => {
              setFenster(null);
              aendern.mutate({ alt: tag, neu: null });
              zurueck(router);
            }}
          />
        </AnsichtSheet>
      )}
      {fenster === 'umbenennen' && (
        <Umbenennen
          tag={tag}
          onClose={() => setFenster(null)}
          onName={(neu) => {
            setFenster(null);
            if (neu === tag) return;
            hapticSuccess();
            aendern.mutate({ alt: tag, neu }, { onSuccess: () => router.setParams({ tag: neu }) });
          }}
        />
      )}
    </View>
  );
}

function Umbenennen({ tag, onClose, onName }: { tag: string; onClose: () => void; onName: (neu: string) => void }) {
  const colors = useColors();
  const [name, setName] = useState(tag);
  const neu = normalizeTag(name);
  // Nur Ziffern liest keine Notiz als Tag („#1“).
  const geht = /\p{L}/u.test(neu);
  return (
    <BottomSheet
      visible
      title="Tag umbenennen"
      onClose={onClose}
      footer={
        <GlassButton accessibilityLabel="Tag umbenennen" disabled={!geht} onPress={() => onName(neu)}>
          <Type variant="label" tone="auf">Umbenennen</Type>
        </GlassButton>
      }
    >
      <InsetField>
        <TextInput
          value={name}
          onChangeText={setName}
          autoFocus
          autoCapitalize="none"
          returnKeyType="done"
          onSubmitEditing={() => geht && onName(neu)}
          accessibilityLabel="Neuer Name des Tags"
          style={[{ minHeight: 46, paddingHorizontal: Spacing.md, fontSize: T.md, color: colors.text }, webNoOutline]}
        />
      </InsetField>
      <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>
        Gilt für alle Aufgaben, Notizen, intelligenten Ordner und gespeicherten Filter.
      </Type>
    </BottomSheet>
  );
}
