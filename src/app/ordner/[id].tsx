// ordner/[id].tsx — ein Ordner: seine Unterordner und seine Notizen. Ein
// intelligenter zeigt, was seinen Regeln entspricht, und sagt, welche das sind.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Folder, FolderPlus, FolderSearch, MoreHorizontal, Pencil } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';

import { GlassPanel } from '@/components/GlassPanel';
import { NeuKnopf, ScreenKopf } from '@/components/NeuKnopf';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { AnsichtSheet, AuswahlLeiste, NotizListe, useNeueNotiz } from '@/components/notiz/NotizListe';
import { OrdnerSheet } from '@/components/notiz/OrdnerSheet';
import { OrdnerZeilen } from '@/components/notiz/OrdnerZeilen';
import { PressableScale } from '@/components/PressableScale';
import { QuickAdd } from '@/components/QuickAdd';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { AktionsZeile } from '@/components/SheetParts';
import { EmptyState } from '@/components/StateView';
import { Type } from '@/components/Type';
import { useFolders, useMitAnhang } from '@/data/folderQueries';
import { useNotes } from '@/data/noteQueries';
import { usePeople } from '@/data/personQueries';
import { useLists } from '@/data/queries';
import { hapticSelect } from '@/lib/haptics';
import { neueNotizIn, notizenIn, ordnerPfad, regelnText } from '@/lib/ordnerLogic';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';
import { useColors } from '@/theme/ThemeProvider';
import { Spacing } from '@/theme/theme.tokens';

export default function OrdnerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const router = useRouter();
  const today = useToday();
  const ordnerListe = useFolders();
  const folders = ordnerListe.data;
  const { data: notes } = useNotes();
  const { data: lists } = useLists();
  const { data: people } = usePeople();
  const mitAnhang = useMitAnhang();
  const neueNotiz = useNeueNotiz();
  const [fenster, setFenster] = useState<'ansicht' | 'bearbeiten' | 'unterordner' | null>(null);
  const [auswahl, setAuswahl] = useState<Set<string> | null>(null);

  const ordner = (folders ?? []).find((f) => f.id === id);
  const fehlt = useFehlt(!!ordner, ordnerListe);
  const inhalt = useMemo(() => (ordner ? notizenIn(ordner, notes ?? [], { today, mitAnhang }) : []), [ordner, notes, today, mitAnhang]);

  if (fehlt) return <NichtGefunden title="Diesen Ordner gibt es nicht mehr" body="Vielleicht wurde er gelöscht — seine Notizen stehen im Tab „Notizen“ oder im Papierkorb." />;
  if (!ordner) return <Screen withTabBar={false}>{null}</Screen>;

  const pfad = ordnerPfad(folders ?? [], ordner.parentId);
  const kinder = (folders ?? []).some((f) => f.parentId === ordner.id);
  const Icon = ordner.smart ? FolderSearch : Folder;
  const worte = ordner.smart
    ? regelnText(ordner.smart, { liste: (l) => (lists ?? []).find((x) => x.id === l)?.name, person: (p) => (people ?? []).find((x) => x.id === p)?.name })
    : '';

  return (
    <View style={{ flex: 1 }}>
      <Screen withTabBar={false} mitZeile>
        <Reveal>
          <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm, marginLeft: -Spacing.sm, alignSelf: 'flex-start' }}>
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <ScreenKopf
            links={<Icon size={22} color={colors.teal} strokeWidth={2} />}
            titel={<Type variant="title" numberOfLines={2} style={{ flex: 1 }}>{ordner.name}</Type>}
            unter={
              <Type variant="caption" tone="text3" tabular style={{ marginTop: Spacing.xs }}>
                {[pfad && `in ${pfad}`, inhalt.length === 1 ? '1 Notiz' : `${inhalt.length} Notizen`, worte].filter(Boolean).join(' · ')}
              </Type>
            }
            aktionen={
              <>
                <PressableScale
                  accessibilityLabel="Ansicht und Ordner"
                  onPress={() => {
                    hapticSelect();
                    setFenster('ansicht');
                  }}
                  style={{ padding: Spacing.sm }}
                >
                  <MoreHorizontal size={20} color={colors.text3} strokeWidth={2} />
                </PressableScale>
                <NeuKnopf label="Neue Notiz in diesem Ordner" onPress={() => neueNotiz(neueNotizIn(ordner))} />
              </>
            }
          />
        </Reveal>

        {kinder && (
          <Reveal delay={60}>
            <GlassPanel>
              <Type variant="eyebrow" tone="text3">Ordner</Type>
              <OrdnerZeilen ab={ordner.id} />
            </GlassPanel>
          </Reveal>
        )}

        <Reveal delay={90}>
          <GlassPanel>
            {inhalt.length === 0 ? (
              <EmptyState
                icon={<Icon size={20} color={colors.teal} strokeWidth={2} />}
                title={ordner.smart ? 'Gerade passt nichts' : 'Noch leer'}
                body={ordner.smart ? 'Sobald eine Notiz den Regeln entspricht, steht sie hier.' : 'Mit dem Plus schreibst du hier hinein. Andere Notizen verschiebst du mit langem Drücken.'}
              />
            ) : (
              <NotizListe notes={inhalt} mitOrdner={!!ordner.smart} auswahl={auswahl} onAuswahl={setAuswahl} />
            )}
          </GlassPanel>
        </Reveal>
      </Screen>
      {auswahl ? (
        <AuswahlLeiste notes={inhalt} auswahl={auswahl} onAuswahl={setAuswahl} ueberTabBar={false} />
      ) : (
        <QuickAdd ueberTabBar={false} folderId={ordner.smart ? null : ordner.id} />
      )}

      {fenster === 'ansicht' && (
        <AnsichtSheet titel={ordner.name} onClose={() => setFenster(null)} onAuswaehlen={inhalt.length > 0 ? () => setAuswahl(new Set()) : undefined}>
          <AktionsZeile Icon={Pencil} label="Ordner bearbeiten" onPress={() => setFenster('bearbeiten')} />
          {!ordner.smart && <AktionsZeile Icon={FolderPlus} label="Unterordner anlegen" onPress={() => setFenster('unterordner')} />}
        </AnsichtSheet>
      )}
      {fenster === 'bearbeiten' && <OrdnerSheet ordner={ordner} onClose={() => setFenster(null)} onGeloescht={() => zurueck(router)} />}
      {fenster === 'unterordner' && <OrdnerSheet ordner={null} parentId={ordner.id} onClose={() => setFenster(null)} />}
    </View>
  );
}
