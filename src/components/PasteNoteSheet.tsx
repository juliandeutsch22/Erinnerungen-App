// PasteNoteSheet.tsx — Umzugshelfer für Apple Notizen: Da Apple keine API
// für die Notizen-App anbietet, geht der Umzug per Kopieren & Einfügen.
// Eingefügter Text wird zu EINER Notiz (erste Zeile = Titel); das Sheet
// bleibt offen, damit mehrere Notizen zügig nacheinander wandern können.
import { ClipboardPaste } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { GlassButton } from '@/components/GlassButton';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { useCreateNote } from '@/data/noteQueries';
import { hapticSuccess } from '@/lib/haptics';
import { noteTitle } from '@/lib/noteLogic';
import { ausMarkdown, schreibe } from '@/lib/notizForm';
import { ausHtml, traegtForm } from '@/lib/notizHtml';
import { webNoOutline } from '@/theme/layout';
import { rememberUndo } from '@/lib/undo';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing, T } from '@/theme/theme.tokens';

export function PasteNoteSheet({ onClose }: { onClose: () => void }) {
  const colors = useColors();
  const createNote = useCreateNote();
  const [text, setText] = useState('');
  const [savedCount, setSavedCount] = useState(0);
  const [lastTitle, setLastTitle] = useState<string | null>(null);

  // Im Browser kommt die Form mit (Überschriften, Checklisten, Tabellen); aus reinem
  // Text wird sie gelesen.
  const feld = useRef<React.ElementRef<typeof TextInput>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const el = feld.current as unknown as HTMLTextAreaElement | null;
    const einfuegen = (e: ClipboardEvent) => {
      const html = e.clipboardData?.getData('text/html') ?? '';
      const roh = e.clipboardData?.getData('text/plain') ?? '';
      const neu = html && traegtForm(html) ? schreibe(ausHtml(html)) : ausMarkdown(roh);
      if (!el || !neu) return;
      e.preventDefault();
      setText(el.value.slice(0, el.selectionStart) + neu + el.value.slice(el.selectionEnd));
    };
    el?.addEventListener('paste', einfuegen);
    return () => el?.removeEventListener('paste', einfuegen);
  }, []);

  const body = (Platform.OS === 'web' ? text : ausMarkdown(text)).trim();
  const save = () => {
    if (!body || createNote.isPending) return;
    createNote.mutate(
      { body },
      {
        onSuccess: (note) => {
          hapticSuccess();
          setSavedCount((n) => n + 1);
          setLastTitle(noteTitle(note.body));
          setText('');
        },
      },
    );
  };

  return (
    <BottomSheet
      visible
      title="Notizen einfügen"
      onClose={() => {
        if (body && !createNote.isPending) rememberUndo('Eingefügter Text verworfen', () => createNote.mutate({ body }));
        onClose();
      }}
      footer={
        <GlassButton accessibilityLabel="Als Notiz speichern" onPress={save} disabled={!body || createNote.isPending}>
          <ClipboardPaste size={17} color={colors.auf} strokeWidth={2.2} />
          <Type variant="label" tone="auf">Als Notiz speichern</Type>
        </GlassButton>
      }
    >
      <Type variant="caption" tone="text3">
        So wandert eine Apple-Notiz um: In der Notizen-App die Notiz öffnen, alles markieren und
        kopieren — hier einfügen und speichern. Die erste Zeile wird zum Titel. Das Fenster bleibt
        offen für die nächste Notiz.
      </Type>
      <TextInput
        ref={feld}
        value={text}
        onChangeText={setText}
        placeholder="Hier einfügen…"
        placeholderTextColor={colors.text3}
        multiline
        accessibilityLabel="Notiztext einfügen"
        style={[
          {
            marginTop: Spacing.md,
            minHeight: 140,
            maxHeight: 260,
            borderRadius: R.md,
            borderWidth: 1,
            borderColor: colors.chipBorder,
            backgroundColor: colors.chip,
            padding: Spacing.md,
            fontSize: T.md,
            lineHeight: T.md * 1.5,
            color: colors.text,
            textAlignVertical: 'top',
          },
          webNoOutline,
        ]}
      />
      {savedCount > 0 && (
        <View style={{ marginTop: Spacing.sm }}>
          <Type variant="caption" tone="teal" tabular>
            {savedCount === 1 ? '1 Notiz gespeichert' : `${savedCount} Notizen gespeichert`}
            {lastTitle ? ` — zuletzt: „${lastTitle}"` : ''}
          </Type>
        </View>
      )}
    </BottomSheet>
  );
}
