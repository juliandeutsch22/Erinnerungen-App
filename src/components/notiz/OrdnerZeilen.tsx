// OrdnerZeilen.tsx — Ordner untereinander, Unterordner aufklappbar. Langes Drücken
// bearbeitet; denselben Weg gibt es im Ordner selbst über „⋯“.
import { useRouter } from 'expo-router';
import { ChevronRight, Folder, FolderSearch } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { DisclosureChevron } from '@/components/DisclosureChevron';
import { OrdnerSheet } from '@/components/notiz/OrdnerSheet';
import { PressableScale } from '@/components/PressableScale';
import { Type } from '@/components/Type';
import { Zeile } from '@/components/Zeile';
import { useFolders, useMitAnhang } from '@/data/folderQueries';
import { useNotes } from '@/data/noteQueries';
import type { NoteFolder } from '@/data/types';
import { hapticSelect } from '@/lib/haptics';
import { notizenIn, ordnerBaum } from '@/lib/ordnerLogic';
import { useToday } from '@/lib/useToday';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export function OrdnerZeilen({ ab = null }: { ab?: string | null }) {
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const { data: folders } = useFolders();
  const { data: notes } = useNotes();
  const mitAnhang = useMitAnhang();
  const [auf, setAuf] = useState<Set<string>>(new Set());
  const [bearbeiten, setBearbeiten] = useState<NoteFolder | null>(null);

  const baum = useMemo(() => ordnerBaum(folders ?? [], ab), [folders, ab]);
  const zahl = useMemo(() => new Map(baum.map(({ ordner }) => [ordner.id, notizenIn(ordner, notes ?? [], { today, mitAnhang }).length])), [baum, notes, today, mitAnhang]);

  // Sichtbar ist, was unter lauter aufgeklappten Ordnern liegt.
  const zu: number[] = [];
  const sichtbar = baum.filter(({ ordner, tiefe }) => {
    while (zu.length > 0 && zu[zu.length - 1] >= tiefe) zu.pop();
    if (zu.length > 0) return false;
    if (!auf.has(ordner.id)) zu.push(tiefe);
    return true;
  });
  const hatKinder = new Set(baum.flatMap(({ tiefe }, i) => (baum[i + 1]?.tiefe > tiefe ? [baum[i].ordner.id] : [])));

  return (
    <View>
      {sichtbar.map(({ ordner, tiefe }) => {
        const Icon = ordner.smart ? FolderSearch : Folder;
        const n = zahl.get(ordner.id) ?? 0;
        const offen = auf.has(ordner.id);
        return (
          <Zeile key={ordner.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: tiefe * 20 }}>
              <PressableScale
                accessibilityLabel={`Ordner „${ordner.name}“ öffnen, ${n === 1 ? '1 Notiz' : `${n} Notizen`}`}
                onPress={() => router.push(`/ordner/${ordner.id}`)}
                onLongPress={() => {
                  hapticSelect();
                  setBearbeiten(ordner);
                }}
                pressedScale={0.99}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 46 }}
              >
                <Icon size={18} color={colors.teal} strokeWidth={2} />
                <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>{ordner.name}</Type>
                <Type variant="caption" tone="text3" tabular>{n}</Type>
                {!hatKinder.has(ordner.id) && <ChevronRight size={16} color={colors.text3} strokeWidth={2} />}
              </PressableScale>
              {hatKinder.has(ordner.id) && (
                <PressableScale
                  accessibilityLabel={offen ? `Unterordner von „${ordner.name}“ ausblenden` : `Unterordner von „${ordner.name}“ anzeigen`}
                  accessibilityState={{ expanded: offen }}
                  onPress={() => {
                    hapticSelect();
                    setAuf((a) => {
                      const neu = new Set(a);
                      if (!neu.delete(ordner.id)) neu.add(ordner.id);
                      return neu;
                    });
                  }}
                  style={{ width: 44, height: 44, marginRight: -14, alignItems: 'center', justifyContent: 'center' }}
                >
                  <DisclosureChevron open={offen} color={colors.text3} />
                </PressableScale>
              )}
            </View>
          </Zeile>
        );
      })}
      {bearbeiten && <OrdnerSheet ordner={bearbeiten} onClose={() => setBearbeiten(null)} />}
    </View>
  );
}
