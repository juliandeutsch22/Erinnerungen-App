// OrdnerWahl.tsx — in welchen Ordner? Als Block im Fenster, das ihn braucht; ein
// neuer Ordner entsteht gleich hier, in dem Moment, in dem man ihn vermisst.
import { Check, Folder, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { InsetField } from '@/components/InsetField';
import { PressableScale } from '@/components/PressableScale';
import { AktionsZeile, Aktionen } from '@/components/SheetParts';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { useCreateFolder, useFolders } from '@/data/folderQueries';
import { useNotizenAendern } from '@/data/noteQueries';
import { hapticSuccess } from '@/lib/haptics';
import { moeglicheOrte } from '@/lib/ordnerLogic';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing, T } from '@/theme/theme.tokens';

export function OrdnerWahl({
  gewaehlt,
  onWahl,
  ohne = 'Ohne Ordner',
  fuer = null,
  anlegbar = true,
}: {
  /** undefined: nichts ist gewählt (mehrere Notizen aus verschiedenen Ordnern). */
  gewaehlt: string | null | undefined;
  onWahl: (id: string | null, name: string) => void;
  ohne?: string;
  /** Dieser Ordner selbst wird verschoben: nicht in sich hinein. */
  fuer?: string | null;
  anlegbar?: boolean;
}) {
  const colors = useColors();
  const { data: folders } = useFolders();
  const createFolder = useCreateFolder();
  const [name, setName] = useState('');
  const orte = moeglicheOrte(folders ?? [], fuer);
  // Ein Ordner, den es nicht mehr gibt, ist keiner.
  const ist = gewaehlt === undefined ? undefined : orte.some((o) => o.ordner.id === gewaehlt) ? gewaehlt : null;
  const haken = <Check size={18} color={colors.teal} strokeWidth={2.4} />;

  const anlegen = () => {
    const n = name.trim();
    if (!n) return;
    hapticSuccess();
    setName('');
    createFolder.mutate({ name: n }, { onSuccess: (f) => onWahl(f.id, f.name) });
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      <Aktionen>
        <AktionsZeile label={ohne} aktiv={ist === null} rechts={ist === null && haken} onPress={() => onWahl(null, ohne)} />
        {orte.map(({ ordner, tiefe }) => (
          <View key={ordner.id} style={{ paddingLeft: tiefe * 20 }}>
            <AktionsZeile Icon={Folder} label={ordner.name} aktiv={ist === ordner.id} rechts={ist === ordner.id && haken} onPress={() => onWahl(ordner.id, ordner.name)} />
          </View>
        ))}
      </Aktionen>
      {anlegbar && (
        <InsetField>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Neuer Ordner"
              placeholderTextColor={colors.text3}
              returnKeyType="done"
              onSubmitEditing={anlegen}
              accessibilityLabel="Name des neuen Ordners"
              style={[{ flex: 1, minHeight: 46, paddingHorizontal: Spacing.md, fontSize: T.md, color: colors.text }, webNoOutline]}
            />
            <PressableScale accessibilityLabel="Ordner anlegen und wählen" onPress={anlegen} disabled={!name.trim()} style={{ padding: Spacing.md, opacity: name.trim() ? 1 : 0.4 }}>
              <Plus size={18} color={colors.teal} strokeWidth={2.2} />
            </PressableScale>
          </View>
        </InsetField>
      )}
    </View>
  );
}

/** „Verschieben“ für eine oder mehrere Notizen. */
export function VerschiebenSheet({ notizen, onClose }: { notizen: { id: string; folderId?: string | null }[]; onClose: () => void }) {
  const aendern = useNotizenAendern();
  const { data: folders } = useFolders();
  const orte = new Set(notizen.map((n) => (folders?.some((f) => f.id === n.folderId) ? n.folderId! : null)));
  return (
    <BottomSheet visible title={notizen.length === 1 ? 'Notiz verschieben' : `${notizen.length} Notizen verschieben`} onClose={onClose}>
      <OrdnerWahl
        gewaehlt={orte.size === 1 ? [...orte][0] : undefined}
        onWahl={(folderId, name) => {
          const wohin = folderId ? `nach „${name}“ verschoben` : 'aus dem Ordner genommen';
          aendern.mutate({ ids: notizen.map((n) => n.id), patch: { folderId }, label: notizen.length === 1 ? `Notiz ${wohin}` : `${notizen.length} Notizen ${wohin}` });
          onClose();
        }}
      />
      {(folders ?? []).length === 0 && (
        <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>Noch gibt es keinen Ordner. Gib ihm unten einen Namen.</Type>
      )}
    </BottomSheet>
  );
}
