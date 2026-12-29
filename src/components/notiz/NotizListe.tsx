// NotizListe.tsx — Notizen aufgelistet: in Datumsgruppen, als Liste oder Galerie,
// auf Wunsch zum Auswählen. Dieselbe Liste im Tab, in jedem Ordner und beim Tag.
import { useRouter } from 'expo-router';
import { CheckCheck, Folder, FolderInput, Images, Link2, ListChecks, Pin, Share2, Trash2, X } from 'lucide-react-native';
import React, { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Glass } from '@/components/Glass';
import { Kaestchen } from '@/components/Kaestchen';
import { Nachschub } from '@/components/Nachschub';
import { NoteLinkSheet } from '@/components/NoteLinkSheet';
import { VerschiebenSheet } from '@/components/notiz/OrdnerWahl';
import { PressableScale } from '@/components/PressableScale';
import { Schalter } from '@/components/Schalter';
import { Seam } from '@/components/Seam';
import { Segment } from '@/components/Segment';
import { AktionsZeile, Aktionen } from '@/components/SheetParts';
import { StoredImage } from '@/components/StoredImage';
import { Type } from '@/components/Type';
import { Wischzeile } from '@/components/Wischzeile';
import { Zeile } from '@/components/Zeile';
import { useFolders, useMitAnhang } from '@/data/folderQueries';
import { useCreateNote, useNotizenAendern } from '@/data/noteQueries';
import { useAllPhotos } from '@/data/photoQueries';
import { useLists } from '@/data/queries';
import type { Note } from '@/data/types';
import { formatDueDate, toDateStr } from '@/lib/dates';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { checklistProgress, notePreview, noteTitle } from '@/lib/noteLogic';
import { aufteilen, useNachschub } from '@/lib/nachschub';
import { klartext } from '@/lib/notizForm';
import { gruppiert, notizZuAnhang, type NotizSort } from '@/lib/ordnerLogic';
import { shareText } from '@/lib/share';
import { noteShareTitle, noteToShareText } from '@/lib/shareText';
import { useToday } from '@/lib/useToday';
import { useZeileDraft } from '@/lib/zeileDraft';
import { MAX_CONTENT_WIDTH, useBreit, useFussraum } from '@/theme/layout';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { R, Spacing, T } from '@/theme/theme.tokens';

/** Das Plus: legt sofort an und springt hinein. Was in der Eingabezeile steht,
 *  wandert mit. */
export function useNeueNotiz() {
  const router = useRouter();
  const createNote = useCreateNote();
  const leeren = useZeileDraft((s) => s.leeren);
  return ({ body = '', pinned, ...ort }: { body?: string; folderId?: string | null; listId?: string | null; personId?: string | null; pinned?: boolean } = {}) => {
    hapticSuccess();
    const anfang = useZeileDraft.getState().text.trim();
    createNote.mutate(
      { ...ort, pinned, body: anfang ? anfang + body : body },
      { onSuccess: (n) => router.push(`/notiz/${n.id}`) },
    );
    if (anfang) leeren();
  };
}

export function NotizListe({
  notes,
  mitOrdner = false,
  auswahl = null,
  onAuswahl,
}: {
  notes: Note[];
  /** Den Ordner dazuschreiben — überall, wo man nicht schon in ihm steht. */
  mitOrdner?: boolean;
  auswahl?: Set<string> | null;
  onAuswahl?: (a: Set<string> | null) => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const ton = useListenTon();
  const today = useToday();
  const breit = useBreit();
  const ansicht = useSettings((s) => s.notizAnsicht);
  const { data: lists } = useLists();
  const { data: folders } = useFolders();
  const { data: photos } = useAllPhotos();
  const mitAnhang = useMitAnhang();
  const [menue, setMenue] = useState<Note | null>(null);

  const alle = useMemo(() => gruppiert(notes, ansicht, today), [notes, ansicht, today]);
  const { zahl, mehr } = useNachschub(notes.length);
  const gruppen = useMemo(() => {
    const teile = aufteilen(zahl, ...alle.map((g) => g.notes));
    return alle.map((g, i) => ({ ...g, notes: teile[i] })).filter((g) => g.notes.length > 0);
  }, [alle, zahl]);
  const farbe = useMemo(() => new Map((lists ?? []).map((l) => [l.id, ton(l.color)])), [lists, ton]);
  const ordner = useMemo(() => new Map((folders ?? []).map((f) => [f.id, f.name])), [folders]);
  const bild = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of photos ?? []) {
      const n = notizZuAnhang(p.eventId);
      if (n && !m.has(n)) m.set(n, p.uri);
    }
    return m;
  }, [photos]);

  const tippe = (n: Note) => {
    if (!auswahl) return router.push(`/notiz/${n.id}`);
    hapticSelect();
    const neu = new Set(auswahl);
    if (!neu.delete(n.id)) neu.add(n.id);
    onAuswahl?.(neu);
  };
  // Immer dieselben zwei Rückrufe, dann zeichnet sich nur neu, was sich änderte.
  const halte = (n: Note) => {
    if (auswahl) return;
    hapticSelect();
    setMenue(n);
  };
  const jetzt = useRef({ tippe, halte });
  useLayoutEffect(() => {
    jetzt.current = { tippe, halte };
  });
  const onPress = useCallback((n: Note) => jetzt.current.tippe(n), []);
  const onLongPress = useCallback((n: Note) => jetzt.current.halte(n), []);
  const bauteil = (n: Note) => ({
    note: n,
    datum: formatDueDate(toDateStr(new Date(ansicht.sort === 'erstellt' ? n.createdAt : n.updatedAt)), today),
    farbe: n.listId ? farbe.get(n.listId) : undefined,
    ordner: mitOrdner && n.folderId ? ordner.get(n.folderId) : undefined,
    bild: bild.get(n.id),
    anhang: mitAnhang.has(n.id),
    gewaehlt: auswahl ? auswahl.has(n.id) : null,
    onPress,
    onLongPress,
  });

  return (
    <>
      {gruppen.map((g, gi) => (
        <Zeile key={g.key}>
          {gi > 0 && <Seam marginVertical={Spacing.md} />}
          {g.title !== '' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
              {g.key === 'pinned' && <Pin size={11} color={colors.teal} strokeWidth={2.2} />}
              <Type variant="eyebrow" tone={g.key === 'pinned' ? 'teal' : 'text3'}>{g.title}</Type>
            </View>
          )}
          {ansicht.galerie ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: Spacing.sm, marginHorizontal: -Spacing.xs }}>
              {g.notes.map((n) => (
                <View key={n.id} style={{ width: breit ? '33.333%' : '50%', padding: Spacing.xs }}>
                  <NotizKarte {...bauteil(n)} />
                </View>
              ))}
            </View>
          ) : (
            <View style={{ marginTop: Spacing.xs }}>
              {g.notes.map((n, i) => (
                <Zeile key={n.id}>
                  {i > 0 && <Seam marginVertical={2} />}
                  <NotizZeile {...bauteil(n)} />
                </Zeile>
              ))}
            </View>
          )}
        </Zeile>
      ))}
      <Nachschub mehr={mehr} />
      {menue && <NotizMenue note={menue} onClose={() => setMenue(null)} onAuswaehlen={onAuswahl && (() => onAuswahl(new Set([menue.id])))} />}
    </>
  );
}

type Bauteil = {
  note: Note;
  datum: string;
  farbe?: string;
  ordner?: string;
  bild?: string;
  anhang: boolean;
  /** null: es wird gerade nichts ausgewählt. */
  gewaehlt: boolean | null;
  onPress: (n: Note) => void;
  onLongPress: (n: Note) => void;
};

/** Checklisten-Stand, Anhang, Ordner, Datum. */
function Stand({ note, datum, ordner, anhang }: Pick<Bauteil, 'note' | 'datum' | 'ordner' | 'anhang'>) {
  const colors = useColors();
  const p = checklistProgress(note.body);
  const fertig = p.done === p.total;
  return (
    <>
      {ordner && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 }}>
          <Folder size={11} color={colors.text3} strokeWidth={2} />
          <Type variant="caption" tone="text3" numberOfLines={1} style={{ flexShrink: 1 }}>{ordner}</Type>
        </View>
      )}
      {anhang && <Images size={11} color={colors.text3} strokeWidth={2} />}
      {p.total > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <ListChecks size={11} color={fertig ? colors.teal : colors.text3} strokeWidth={2} />
          <Type variant="caption" tone={fertig ? 'teal' : 'text3'} tabular>{p.done}/{p.total}</Type>
        </View>
      )}
      <Type variant="caption" tone="text3" tabular numberOfLines={1}>{datum}</Type>
    </>
  );
}

const sagt = (n: Note, gewaehlt: boolean | null) => `Notiz „${noteTitle(n.body)}“ ${gewaehlt === null ? 'öffnen' : gewaehlt ? 'abwählen' : 'auswählen'}`;

/** Wisch nach rechts heftet an, nach links legt in den Papierkorb. Der Punkt vor
 *  dem Titel ist die Farbe der Liste. */
const NotizZeile = memo(function NotizZeile({ note, farbe, bild, gewaehlt, onPress, onLongPress, ...stand }: Bauteil) {
  const aendern = useNotizenAendern();
  const zeile = (
    <PressableScale
      accessibilityLabel={sagt(note, gewaehlt)}
      accessibilityState={{ selected: gewaehlt === true }}
      onPress={() => onPress(note)}
      onLongPress={() => onLongPress(note)}
      pressedScale={0.99}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm }}
    >
      {gewaehlt !== null && <Kaestchen an={gewaehlt} />}
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
          {farbe && <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: farbe }} />}
          <Type variant="heading" numberOfLines={1} style={{ flex: 1, fontSize: T.lg, lineHeight: T.lg * 1.3 }}>{noteTitle(note.body)}</Type>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <Type variant="caption" tone="text2" numberOfLines={1} style={{ flex: 1 }}>{notePreview(note.body) || ' '}</Type>
          <Stand note={note} {...stand} />
        </View>
      </View>
      {bild && <StoredImage uri={bild} style={{ width: 44, height: 44, borderRadius: R.sm }} />}
    </PressableScale>
  );
  // Beim Auswählen meint ein Wisch nichts Einzelnes.
  if (gewaehlt !== null) return zeile;
  return (
    <Wischzeile
      nachRechts={{
        label: note.pinned ? 'Lösen' : 'Anheften',
        Icon: Pin,
        onAktion: () => {
          hapticSelect();
          aendern.mutate({ ids: [note.id], patch: { pinned: !note.pinned } });
        },
      }}
      nachLinks={{
        label: 'Löschen',
        Icon: Trash2,
        gefahr: true,
        entfernt: true,
        onAktion: () => {
          hapticSelect();
          aendern.mutate({ ids: [note.id], patch: { deletedAt: new Date().toISOString() }, label: 'Notiz in den Papierkorb gelegt' });
        },
      }}
    >
      {zeile}
    </Wischzeile>
  );
});

/** In der Galerie: der Anfang des Texts wie auf einem kleinen Blatt. */
const NotizKarte = memo(function NotizKarte({ note, farbe, bild, gewaehlt, onPress, onLongPress, ...stand }: Bauteil) {
  const colors = useColors();
  const text = klartext(note.body).split('\n').filter((z) => z.trim()).slice(1, 9).join('\n');
  return (
    <PressableScale
      accessibilityLabel={sagt(note, gewaehlt)}
      accessibilityState={{ selected: gewaehlt === true }}
      onPress={() => onPress(note)}
      onLongPress={() => onLongPress(note)}
      style={{
        height: 168,
        borderRadius: R.md,
        borderWidth: 1,
        borderColor: gewaehlt ? colors.auswahlKontur : colors.border2,
        backgroundColor: gewaehlt ? colors.auswahl : colors.bg2,
        padding: Spacing.sm + 2,
        gap: Spacing.xs,
        overflow: 'hidden',
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
        {farbe && <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: farbe }} />}
        <Type variant="label" numberOfLines={1} style={{ flex: 1 }}>{noteTitle(note.body)}</Type>
        {gewaehlt !== null && <Kaestchen an={gewaehlt} />}
      </View>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        {bild ? (
          <StoredImage uri={bild} style={{ width: '100%', height: '100%', borderRadius: R.sm }} />
        ) : (
          <Type variant="caption" tone="text2" numberOfLines={5}>{text}</Type>
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
        <Stand note={note} {...stand} />
      </View>
    </PressableScale>
  );
});

/** Langes Drücken auf eine Notiz. */
function NotizMenue({ note, onClose, onAuswaehlen }: { note: Note; onClose: () => void; onAuswaehlen?: () => void }) {
  const aendern = useNotizenAendern();
  const [weiter, setWeiter] = useState<'ordner' | 'zuweisen' | null>(null);
  if (weiter === 'ordner') return <VerschiebenSheet notizen={[note]} onClose={onClose} />;
  if (weiter === 'zuweisen') return <NoteLinkSheet noteId={note.id} onClose={onClose} />;
  const tu = (patch: Parameters<typeof aendern.mutate>[0]['patch'], label?: string) => {
    aendern.mutate({ ids: [note.id], patch, label });
    onClose();
  };
  return (
    <BottomSheet visible title="Notiz" onClose={onClose}>
      <Type variant="caption" tone="text3" numberOfLines={1} style={{ marginBottom: Spacing.md }}>{noteTitle(note.body)}</Type>
      <Aktionen>
        <AktionsZeile Icon={Pin} label={note.pinned ? 'Lösen' : 'Anheften'} onPress={() => tu({ pinned: !note.pinned })} />
        <AktionsZeile Icon={FolderInput} label="In Ordner verschieben" onPress={() => setWeiter('ordner')} />
        <AktionsZeile Icon={Link2} label="Mit Liste, Person oder Termin verknüpfen" onPress={() => setWeiter('zuweisen')} />
        {note.body.trim() !== '' && (
          <AktionsZeile Icon={Share2} label="Teilen" onPress={() => { onClose(); void shareText(noteToShareText(note.body), noteShareTitle(note.body)); }} />
        )}
        {onAuswaehlen && <AktionsZeile Icon={CheckCheck} label="Mehrere auswählen" onPress={() => { onClose(); onAuswaehlen(); }} />}
        <AktionsZeile Icon={Trash2} label="In den Papierkorb legen" gefahr onPress={() => tu({ deletedAt: new Date().toISOString() }, 'Notiz in den Papierkorb gelegt')} />
      </Aktionen>
    </BottomSheet>
  );
}

/** Steht beim Auswählen dort, wo sonst die Eingabezeile ist. */
export function AuswahlLeiste({ notes, auswahl, onAuswahl, ueberTabBar = true }: { notes: Note[]; auswahl: Set<string>; onAuswahl: (a: Set<string> | null) => void; ueberTabBar?: boolean }) {
  const colors = useColors();
  const breit = useBreit();
  const unten = useFussraum({ insel: ueberTabBar, zeile: false }) - Spacing.lg + (ueberTabBar && !breit ? Spacing.xs : 0);
  const aendern = useNotizenAendern();
  const [verschieben, setVerschieben] = useState(false);
  // Was inzwischen fort ist (anderes Gerät), zählt nicht mehr mit.
  const gewaehlt = notes.filter((n) => auswahl.has(n.id));
  const alle = gewaehlt.length === notes.length;
  const leer = gewaehlt.length === 0;
  const knopf = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: leer ? 0.35 : 1 } as const;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: unten, alignItems: 'center', paddingHorizontal: breit ? Spacing.xl : Spacing.sm }}>
      <View style={{ width: '100%', maxWidth: MAX_CONTENT_WIDTH }}>
        <Glass variant="pill" contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingVertical: 6, paddingLeft: Spacing.md, paddingRight: 6 }}>
          <Type variant="label" tabular numberOfLines={1} style={{ flex: 1 }}>{leer ? 'Notizen auswählen' : `${gewaehlt.length} ausgewählt`}</Type>
          <PressableScale accessibilityLabel={alle ? 'Keine auswählen' : 'Alle auswählen'} onPress={() => { hapticSelect(); onAuswahl(new Set(alle ? [] : notes.map((n) => n.id))); }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.sm }}>
            <Type variant="label" tone="teal">{alle ? 'Keine' : 'Alle'}</Type>
          </PressableScale>
          <PressableScale accessibilityLabel="Ausgewählte verschieben" disabled={leer} onPress={() => setVerschieben(true)} style={knopf}>
            <FolderInput size={20} color={colors.teal} strokeWidth={2} />
          </PressableScale>
          <PressableScale
            accessibilityLabel="Ausgewählte in den Papierkorb legen"
            disabled={leer}
            onPress={() => {
              hapticSelect();
              const n = gewaehlt.length;
              aendern.mutate({ ids: gewaehlt.map((x) => x.id), patch: { deletedAt: new Date().toISOString() }, label: n === 1 ? 'Notiz in den Papierkorb gelegt' : `${n} Notizen in den Papierkorb gelegt` });
              onAuswahl(null);
            }}
            style={knopf}
          >
            <Trash2 size={20} color={colors.danger} strokeWidth={2} />
          </PressableScale>
          <PressableScale accessibilityLabel="Auswahl beenden" onPress={() => onAuswahl(null)} style={{ ...knopf, opacity: 1 }}>
            <X size={20} color={colors.text2} strokeWidth={2} />
          </PressableScale>
        </Glass>
      </View>
      {verschieben && <VerschiebenSheet notizen={gewaehlt} onClose={() => { setVerschieben(false); onAuswahl(null); }} />}
    </View>
  );
}

const SORTIERT = [
  { value: 'bearbeitet', label: 'Bearbeitet' },
  { value: 'erstellt', label: 'Erstellt' },
  { value: 'titel', label: 'Titel' },
] as const satisfies readonly { value: NotizSort; label: string }[];
const DARSTELLUNG = [
  { value: 'liste', label: 'Liste' },
  { value: 'galerie', label: 'Galerie' },
] as const;

/** „⋯“ über einer Notizliste: eigene Aktionen oben, darunter die Ansicht. */
export function AnsichtSheet({ titel = 'Ansicht', children, onAuswaehlen, onClose }: { titel?: string; children?: React.ReactNode; onAuswaehlen?: () => void; onClose: () => void }) {
  const ansicht = useSettings((s) => s.notizAnsicht);
  const setze = (patch: Partial<typeof ansicht>) => useSettings.setState((s) => ({ notizAnsicht: { ...s.notizAnsicht, ...patch } }));
  return (
    <BottomSheet visible title={titel} onClose={onClose}>
      <View style={{ gap: Spacing.md }}>
        <Aktionen>
          {children}
          {onAuswaehlen && <AktionsZeile Icon={CheckCheck} label="Notizen auswählen" onPress={() => { onClose(); onAuswaehlen(); }} />}
        </Aktionen>
        <View style={{ gap: Spacing.sm }}>
          <Type variant="eyebrow" tone="text3">Sortieren nach</Type>
          <Segment werte={SORTIERT} wert={ansicht.sort} onWahl={(sort) => setze({ sort })} />
        </View>
        <View style={{ gap: Spacing.sm }}>
          <Type variant="eyebrow" tone="text3">Darstellung</Type>
          <Segment werte={DARSTELLUNG} wert={ansicht.galerie ? 'galerie' : 'liste'} onWahl={(w) => setze({ galerie: w === 'galerie' })} />
        </View>
        {ansicht.sort !== 'titel' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            <Type variant="body">Nach Datum gruppieren</Type>
            <Schalter an={ansicht.gruppen} accessibilityLabel="Nach Datum gruppieren" onWechsel={() => setze({ gruppen: !ansicht.gruppen })} />
          </View>
        )}
      </View>
    </BottomSheet>
  );
}
