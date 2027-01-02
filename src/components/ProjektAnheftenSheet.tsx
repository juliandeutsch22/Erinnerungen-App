// ProjektAnheftenSheet.tsx — „Vorhandenes anheften": bestehende Notizen und
// Chats einem Projekt zuordnen (Tippen heftet an/löst, das Sheet bleibt offen —
// man sieht sofort, was dazugehört).
//
// Das Gegenstück zu „Neue Notiz" / „Assistent fragen" auf dem Projekt-Screen:
// dort entsteht etwas NEUES, das schon zugeordnet ist; hier zieht man etwas
// hinzu, das es längst gibt. Beide Wege sind nötig — sonst müsste man eine alte
// Notiz abschreiben, nur damit sie am richtigen Ort liegt.
//
// Warum Zuordnung statt Ordner: siehe `Note.listId` in data/types.ts.
import { Check } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { AuswahlRest, AuswahlSuche, useAuswahlSuche } from '@/components/AuswahlSuche';
import { BottomSheet } from '@/components/BottomSheet';
import { PressableScale } from '@/components/PressableScale';
import { Group, RowDivider } from '@/components/SheetParts';
import { Type } from '@/components/Type';
import { useChats, useUpdateChat } from '@/data/chatQueries';
import { useNotes, useUpdateNote } from '@/data/noteQueries';
import { hapticSelect } from '@/lib/haptics';
import { noteTitle } from '@/lib/noteLogic';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function ProjektAnheftenSheet({ listId, onClose }: { listId: string; onClose: () => void }) {
  const colors = useColors();
  const { data: notes } = useNotes();
  const { data: chats } = useChats();
  const updateNote = useUpdateNote();
  const updateChat = useUpdateChat();
  const hasKey = useSettings((s) => s.geminiApiKey.length > 0);

  // Zuerst, was schon dazugehört — sonst müsste man zum Lösen erst suchen. Gemeint ist
  // der Stand beim Öffnen: sonst spränge jede Zeile beim Antippen unter dem Finger weg.
  const [dran] = useState(() => new Set([...(notes ?? []), ...(chats ?? [])].filter((x) => x.listId === listId).map((x) => x.id)));
  const suche = useAuswahlSuche();
  const sortierteNotizen = useMemo(() => {
    const aktiv = (notes ?? []).filter((n) => n.deletedAt === null);
    return [...aktiv].sort((a, b) => Number(dran.has(b.id)) - Number(dran.has(a.id)));
  }, [notes, dran]);

  const sortierteChats = useMemo(() => {
    const aktiv = (chats ?? []).filter((c) => c.deletedAt === null);
    return [...aktiv].sort((a, b) => Number(dran.has(b.id)) - Number(dran.has(a.id)));
  }, [chats, dran]);
  const { zeige: auswahlNotizen, mehr: mehrNotizen } = suche.kuerze(sortierteNotizen, (n) => n.body);
  const { zeige: auswahlChats, mehr: mehrChats } = suche.kuerze(sortierteChats, (c) => c.title);

  return (
    <BottomSheet visible title="Anheften" onClose={onClose}>
      <AuswahlSuche text={suche.text} setText={suche.setText} platzhalter={hasKey ? 'Notiz oder Chat suchen' : 'Notiz suchen'} />
      <Type variant="eyebrow" tone="text3" style={{ marginBottom: Spacing.xs }}>Notizen</Type>
      {auswahlNotizen.length === 0 ? (
        <Type variant="caption" tone="text3">{suche.sucht ? 'Keine passende Notiz.' : 'Noch keine Notizen.'}</Type>
      ) : (
        <Group>
          {auswahlNotizen.map((n, i) => {
            const da = n.listId === listId;
            return (
              <React.Fragment key={n.id}>
                {i > 0 && <RowDivider />}
                <PressableScale
                  accessibilityLabel={`Notiz „${noteTitle(n.body)}" ${da ? 'lösen' : 'anheften'}`}
                  onPress={() => {
                    hapticSelect();
                    updateNote.mutate({ id: n.id, patch: { listId: da ? null : listId } });
                  }}
                  pressedScale={0.99}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md }}
                >
                  <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{noteTitle(n.body)}</Type>
                  {da && <Check size={18} color={colors.teal} strokeWidth={2.4} />}
                </PressableScale>
              </React.Fragment>
            );
          })}
        </Group>
      )}
      <AuswahlRest mehr={mehrNotizen} />

      {/* Chats nur mit Schlüssel — ohne Assistent gibt es sie schlicht nicht. */}
      {hasKey && (
        <>
          <Type variant="eyebrow" tone="text3" style={{ marginTop: Spacing.lg, marginBottom: Spacing.xs }}>Chats</Type>
          {auswahlChats.length === 0 ? (
            <Type variant="caption" tone="text3">{suche.sucht ? 'Kein passender Chat.' : 'Noch keine Chats.'}</Type>
          ) : (
            <Group>
              {auswahlChats.map((c, i) => {
                const da = c.listId === listId;
                return (
                  <React.Fragment key={c.id}>
                    {i > 0 && <RowDivider />}
                    <PressableScale
                      accessibilityLabel={`Chat „${c.title}" ${da ? 'lösen' : 'anheften'}`}
                      onPress={() => {
                        hapticSelect();
                        updateChat.mutate({ id: c.id, patch: { listId: da ? null : listId } });
                      }}
                      pressedScale={0.99}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md }}
                    >
                      <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{c.title}</Type>
                      {da && <Check size={18} color={colors.teal} strokeWidth={2.4} />}
                    </PressableScale>
                  </React.Fragment>
                );
              })}
            </Group>
          )}
          <AuswahlRest mehr={mehrChats} />
        </>
      )}

      <View style={{ height: Spacing.sm }} />
    </BottomSheet>
  );
}
