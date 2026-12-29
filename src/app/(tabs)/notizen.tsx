// notizen.tsx — Notizen-Tab: oben die Ordner und Tags, darunter die Notizen ohne Ordner in
// Datumsgruppen (Angeheftet · Heute · Gestern · Letzte 7 Tage …). Liste, Galerie,
// Auswählen und Aktionen kommen aus components/notiz/NotizListe.
// „Zuletzt gelöscht" (30 Tage) unten: Tippen stellt wieder her,
// Swipe links löscht endgültig; Abgelaufenes wird beim Öffnen entfernt.
import { useRouter } from 'expo-router';
import { FolderPlus, MoreHorizontal, NotebookPen, Trash2 } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip } from '@/components/Chip';
import { DisclosureChevron } from '@/components/DisclosureChevron';
import { GlassPanel } from '@/components/GlassPanel';
import { NeuKnopf, NeuLink, ScreenKopf } from '@/components/NeuKnopf';
import { AnsichtSheet, AuswahlLeiste, NotizListe, useNeueNotiz } from '@/components/notiz/NotizListe';
import { OrdnerSheet } from '@/components/notiz/OrdnerSheet';
import { OrdnerZeilen } from '@/components/notiz/OrdnerZeilen';
import { PressableScale } from '@/components/PressableScale';
import { QuickAdd } from '@/components/QuickAdd';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { AktionsZeile } from '@/components/SheetParts';
import { EmptyState, LoadingState } from '@/components/StateView';
import { Type } from '@/components/Type';
import { Wischzeile } from '@/components/Wischzeile';
import { Klapp, Zeile } from '@/components/Zeile';
import { useFolders } from '@/data/folderQueries';
import { useDeleteNote, useNotes, useNotizenAendern, useUpdateNote } from '@/data/noteQueries';
import type { Note } from '@/data/types';
import { formatDueDate, toDateStr } from '@/lib/dates';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { activeNotes, expiredTrash, noteTitle, trashedNotes } from '@/lib/noteLogic';
import { ohneOrdner } from '@/lib/ordnerLogic';
import { alleTags } from '@/lib/tags';
import { useToday } from '@/lib/useToday';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export default function NotizenScreen() {
  const colors = useColors();
  const router = useRouter();
  const { data: notes, isLoading } = useNotes();
  const deleteNote = useDeleteNote();
  const today = useToday();

  const active = useMemo(() => activeNotes(notes ?? []), [notes]);
  const { data: folders } = useFolders();
  const lose = useMemo(() => ohneOrdner(active, folders), [active, folders]);
  const tags = useMemo(() => alleTags(active), [active]);
  const trash = useMemo(() => trashedNotes(notes ?? [], today), [notes, today]);
  const [showTrash, setShowTrash] = useState(false);

  // Housekeeping: abgelaufener Papierkorb (> 30 Tage) wird endgültig entfernt.
  const purged = useRef(false);
  useEffect(() => {
    if (purged.current || !notes) return;
    const expired = expiredTrash(notes, today);
    if (expired.length === 0) return;
    purged.current = true;
    for (const n of expired) deleteNote.mutate(n.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, today]);

  const neueNotiz = useNeueNotiz();
  const [fenster, setFenster] = useState<'ansicht' | 'ordner' | null>(null);
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null);

  return (
    <View style={{ flex: 1 }}>
    <Screen mitZeile>
      <Reveal>
        <ScreenKopf
          titel={<Type variant="title">Notizen</Type>}
          /* Ruhige Zähl-Zeile — dieselbe Stimme wie die anderen Tabs. */
          unter={
            <Type variant="caption" tone="text3" style={{ marginTop: Spacing.xs }} tabular>
              {active.length === 1 ? '1 Notiz' : `${active.length} Notizen`}
              {lose.length < active.length && ` · ${lose.length} ohne Ordner`}
            </Type>
          }
          aktionen={
            <>
              <PressableScale
                accessibilityLabel="Ansicht"
                onPress={() => {
                  hapticSelect();
                  setFenster('ansicht');
                }}
                style={{ padding: Spacing.sm }}
              >
                <MoreHorizontal size={20} color={colors.text3} strokeWidth={2} />
              </PressableScale>
              <NeuKnopf label="Neue Notiz" onPress={() => neueNotiz()} />
            </>
          }
        />
      </Reveal>

      <Reveal delay={60}>
        <GlassPanel>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Type variant="eyebrow" tone="text3">Ordner</Type>
            <NeuLink label="Neuer Ordner" onPress={() => setFenster('ordner')} />
          </View>
          <OrdnerZeilen />
          {tags.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              // Bis an den Rand des Blatts, sonst endet die Reihe mitten im Leeren.
              style={{ marginHorizontal: -Spacing.lg, marginTop: Spacing.sm }}
              contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg }}
            >
              {tags.map(({ tag, zahl }) => (
                <Chip key={tag} label={`#${tag} ${zahl}`} accessibilityLabel={`Alles mit #${tag}`} onPress={() => router.push(`/tag/${encodeURIComponent(tag)}`)} />
              ))}
            </ScrollView>
          )}
        </GlassPanel>
      </Reveal>

      <Reveal delay={90}>
        <GlassPanel>
          {isLoading && (notes ?? []).length === 0 ? (
            <LoadingState />
          ) : active.length === 0 && trash.length === 0 ? (
            <EmptyState
              icon={<NotebookPen size={20} color={colors.teal} strokeWidth={2} />}
              title="Noch keine Notizen"
              body="Gedanken, Ideen, Mitschriften — alles, was keine Aufgabe ist. Mit dem Plus oben beginnt eine."
            />
          ) : (
            <>
              {lose.length === 0 && active.length > 0 ? (
                <EmptyState
                  icon={<NotebookPen size={20} color={colors.teal} strokeWidth={2} />}
                  title="Alles in Ordnern"
                  body="Jede Notiz hat ihren Platz. Was du hier neu schreibst, steht hier, bis du es verschiebst."
                />
              ) : (
                <NotizListe notes={lose} auswahl={auswahl} onAuswahl={setAuswahl} />
              )}

              {/* Zuletzt gelöscht — einklappbar, 30-Tage-Fenster wie Erledigt. */}
              {trash.length > 0 && (
                <>
                  {active.length > 0 && <Seam marginVertical={Spacing.md} />}
                  <PressableScale
                    accessibilityLabel={showTrash ? 'Zuletzt gelöschte ausblenden' : 'Zuletzt gelöschte anzeigen'}
                    onPress={() => {
                      hapticSelect();
                      setShowTrash((v) => !v);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <Type variant="eyebrow" tone="text3">Zuletzt gelöscht · {trash.length}</Type>
                    <DisclosureChevron open={showTrash} color={colors.text3} />
                  </PressableScale>
                  <Klapp offen={showTrash}><View style={{ marginTop: Spacing.xs }}>
                      <Type variant="caption" tone="text3" style={{ marginBottom: Spacing.xs }}>
                        Tippen stellt wieder her · nach 30 Tagen endgültig gelöscht.
                      </Type>
                      {trash.map((n) => (
                        <Zeile key={n.id}><TrashRow note={n} today={today} ordner={folders?.find((f) => f.id === n.folderId)?.name} /></Zeile>
                      ))}
                    </View></Klapp>
                </>
              )}
            </>
          )}
        </GlassPanel>
      </Reveal>
    </Screen>
    {auswahl ? <AuswahlLeiste notes={lose} auswahl={auswahl} onAuswahl={setAuswahl} /> : <QuickAdd />}
    {fenster === 'ansicht' && (
      <AnsichtSheet onClose={() => setFenster(null)} onAuswaehlen={lose.length > 0 ? () => setAuswahl(new Set()) : undefined}>
        <AktionsZeile Icon={FolderPlus} label="Neuer Ordner" onPress={() => setFenster('ordner')} />
      </AnsichtSheet>
    )}
    {fenster === 'ordner' && <OrdnerSheet ordner={null} onClose={() => setFenster(null)} />}
    </View>
  );
}

/** Papierkorb-Zeile: Tippen stellt wieder her, Swipe links löscht endgültig. */
function TrashRow({ note, today, ordner }: { note: Note; today: string; ordner?: string }) {
  const updateNote = useUpdateNote();
  const aendern = useNotizenAendern();
  const deleteNote = useDeleteNote();

  const deletedLabel = note.deletedAt ? formatDueDate(toDateStr(new Date(note.deletedAt)), today) : '';

  const row = (
    <PressableScale
      accessibilityLabel={`Notiz „${noteTitle(note.body)}" wiederherstellen`}
      onPress={() => {
        hapticSuccess();
        // Sie kehrt in ihren Ordner zurück, also nicht in die Liste darüber.
        if (ordner) aendern.mutate({ ids: [note.id], patch: { deletedAt: null }, label: `Notiz in „${ordner}“ wiederhergestellt` });
        else updateNote.mutate({ id: note.id, patch: { deletedAt: null } });
      }}
      pressedScale={0.99}
      style={{ paddingVertical: Spacing.sm, gap: 2, backgroundColor: 'transparent' }}
    >
      <Type variant="body" tone="text2" numberOfLines={1}>{noteTitle(note.body)}</Type>
      <Type variant="caption" tone="text3" tabular>Gelöscht: {deletedLabel}{ordner ? ` · ${ordner}` : ''}</Type>
    </PressableScale>
  );

  return (
    <Wischzeile
      nachLinks={{
        label: 'Endgültig',
        Icon: Trash2,
        gefahr: true,
        entfernt: true,
        onAktion: () => {
          hapticSelect();
          deleteNote.mutate(note.id);
        },
      }}
    >
      {row}
    </Wischzeile>
  );
}
