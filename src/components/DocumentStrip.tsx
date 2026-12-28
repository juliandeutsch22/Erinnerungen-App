// DocumentStrip.tsx — Dokumente eines Termins (Tickets, PDFs, Buchungen):
// Zeilenliste mit Dateiname, Tap öffnet die iOS-Vorschau (QuickLook),
// ✕ löst das Dokument und löscht die Kopie im App-Container.
import { FileText, Paperclip, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Zeile } from '@/components/Zeile';
import { useAddDocument, useDocuments, useRemoveDocument } from '@/data/documentQueries';
import { DateiZuGross } from '@/data/web/dateien';
import { deleteStoredDocument, documentsAvailable, openDocument, pickAndStoreDocument } from '@/lib/documents';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

export function DocumentStrip({ eventId }: { eventId: string }) {
  const colors = useColors();
  const { data: docs } = useDocuments();
  const addDocument = useAddDocument();
  const removeDocument = useRemoveDocument();
  const [picking, setPicking] = useState(false);
  // Zweistufig wie bei Fotos: die Datei ist danach wirklich weg.
  const [fragt, setFragt] = useState<string | null>(null);
  const [hinweis, setHinweis] = useState<string | null>(null);

  const list = (docs ?? []).filter((d) => d.eventId === eventId);

  const onAdd = async () => {
    if (picking) return;
    setPicking(true);
    setHinweis(null);
    try {
      const stored = await pickAndStoreDocument();
      if (stored) {
        await addDocument.mutateAsync({ eventId, name: stored.name, uri: stored.uri });
        hapticSuccess();
      }
    } catch (e) {
      setHinweis(e instanceof DateiZuGross ? e.message : 'Das Dokument konnte nicht gespeichert werden — vielleicht ist der Speicher voll.');
    } finally {
      setPicking(false);
    }
  };

  if (!documentsAvailable && list.length === 0) return null;

  return (
    <View style={{ gap: Spacing.sm }}>
      <Type variant="caption" tone="text3">Dokumente</Type>
      {list.map((d) => (
        <Zeile key={d.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
            <PressableScale
              accessibilityLabel={`Dokument ${d.name} öffnen`}
              onPress={() => {
                hapticSelect();
                void openDocument(d.uri, d.name);
              }}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.sm,
                paddingVertical: Spacing.sm,
                paddingHorizontal: Spacing.md,
                borderRadius: R.md,
                backgroundColor: colors.chip,
              }}
            >
              <FileText size={16} color={colors.teal} strokeWidth={2} />
              <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{d.name}</Type>
            </PressableScale>
            <PressableScale
              accessibilityLabel={fragt === d.id ? `Dokument ${d.name} endgültig löschen` : `Dokument ${d.name} entfernen`}
              hitSlop={8}
              onPress={() => {
                if (fragt !== d.id) {
                  hapticSelect();
                  setFragt(d.id);
                  return;
                }
                // Erst der Eintrag, dann die Datei — scheitert das Erste, bleibt beides.
                void removeDocument.mutateAsync(d.id).then(() => deleteStoredDocument(d.uri), () => {});
              }}
            >
              {fragt === d.id ? <Type variant="label" tone="danger">Löschen?</Type> : <X size={16} color={colors.text3} strokeWidth={2} />}
            </PressableScale>
          </View>
        </Zeile>
      ))}
      {hinweis && <Type variant="caption" tone="text2">{hinweis}</Type>}
      {documentsAvailable && (
        <PressableScale
          accessibilityLabel="Dokument anhängen"
          onPress={onAdd}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: Spacing.sm,
            paddingVertical: Spacing.sm,
            borderRadius: R.md,
            // Tonale Well statt Strichlinie (Design-Leitplanke).
            backgroundColor: colors.chip,
          }}
        >
          {picking ? (
            <ActivityIndicator color={colors.teal} />
          ) : (
            <>
              <Paperclip size={16} color={colors.text3} strokeWidth={2} />
              <Type variant="caption" tone="text3">Dokument anhängen</Type>
            </>
          )}
        </PressableScale>
      )}
    </View>
  );
}
