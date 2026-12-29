// notiz/[id].tsx — eine Notiz schreiben, nach dem Muster von iOS-Notizen: kein
// Speichern-Knopf, die erste Zeile ist der Titel, und Form, Checklisten, Tabellen
// und Verknüpfungen stehen mitten im Text.
//
// Der Text selbst liegt in components/notiz/NotizFeld (Browser und iPhone-App je
// eigen). Hier steht, was ihn umgibt: Sichern, Abgleich, Kopfzeile, Werkzeuge,
// Anhänge. Gespeichert wird EIN Text (lib/notizForm.ts).
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Copy, FileText, FolderInput, ImagePlus, Link2, ListChecks, ListRestart, ListX, MoreHorizontal, Pin, Search, Share2, Sparkles, Trash2, UnfoldVertical, FoldVertical } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/Backdrop';
import { BottomSheet } from '@/components/BottomSheet';
import { DocumentStrip } from '@/components/DocumentStrip';
import { KeyboardDoneBar } from '@/components/KeyboardDone';
import { LinkedChats } from '@/components/LinkedChats';
import { ErwaehntZeilen, useErwaehnungen } from '@/components/LinkedNotes';
import { NoteLinkSheet } from '@/components/NoteLinkSheet';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { type Befehl, type FeldStand, LEERER_STAND, type NotizFeldGriff } from '@/components/notiz/feldTyp';
import { KANN_KLAPPEN, NotizFeld } from '@/components/notiz/NotizFeld';
import { NotizLeiste } from '@/components/notiz/NotizLeiste';
import { NotizSuche } from '@/components/notiz/NotizSuche';
import { NotizWahl, type NotizWahlGriff } from '@/components/notiz/NotizWahl';
import { VerschiebenSheet } from '@/components/notiz/OrdnerWahl';
import { PhotoStrip } from '@/components/PhotoStrip';
import { PressableScale } from '@/components/PressableScale';
import { AktionsZeile, Aktionen } from '@/components/SheetParts';
import { Type } from '@/components/Type';
import { Verweise } from '@/components/Verweise';
import { useCreateChat } from '@/data/chatQueries';
import { useDocuments } from '@/data/documentQueries';
import { useCreateNote, useDeleteNote, useNotes, useUpdateNote } from '@/data/noteQueries';
import { useEventPhotos } from '@/data/photoQueries';
import { useCompleteTask, useCreateTask, useReopenTask, useTasks } from '@/data/queries';
import { getNoteRepository, getTaskRepository } from '@/data/index';
import type { Note } from '@/data/types';
import { beideTexte } from '@/data/web/zusammenfuehren';
import { documentsAvailable } from '@/lib/documents';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { noteTitle } from '@/lib/noteLogic';
import { alsMarkdown, alsVerweis, zielText } from '@/lib/notizForm';
import type { Wahl } from '@/lib/notizWahl';
import { anhangVon } from '@/lib/ordnerLogic';
import { photosAvailable } from '@/lib/photos';
import { rettungMerken } from '@/lib/rettung';
import { shareText } from '@/lib/share';
import { noteShareTitle, noteToShareText } from '@/lib/shareText';
import { rollenKlapptZu } from '@/lib/tastatur';
import { melde, rememberUndo } from '@/lib/undo';
import { useAnhang } from '@/lib/useAnhang';
import { useBeimVerlassen } from '@/lib/useBeimVerlassen';
import { useVerweise } from '@/lib/useVerweise';
import type { Vorschlag } from '@/lib/wahlVorschlaege';
import { merkeZugeklappt, zugeklappt } from '@/lib/zugeklappt';
import { zurueck } from '@/lib/zurueck';
import { SPALTE } from '@/theme/layout';
import { useSettings } from '@/theme/settings.store';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

const AUTOSAVE_MS = 600;
/** Wo getippt wird, verdeckt eine Tastatur den Rest: dort gibt es „Fertig“. */
const MIT_TASTATUR = Platform.OS !== 'web' || (typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);

export default function NotizScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const notes = useNotes();
  const note = (notes.data ?? []).find((n) => n.id === id);
  const fehlt = useFehlt(!!note, notes);
  const [zu, setZu] = useState<{ id: string; zu: string[] } | null>(null);
  useEffect(() => {
    let da = true;
    void zugeklappt(id).then((z) => da && setZu({ id, zu: z }));
    return () => {
      da = false;
    };
  }, [id]);
  if (fehlt) return <NichtGefunden title="Diese Notiz gibt es nicht mehr" body="Vielleicht liegt sie im Papierkorb — er steht ganz unten bei den Notizen." />;
  if (!note || zu?.id !== id) return <View style={{ flex: 1 }}><Backdrop /></View>;
  return <NotizEditor key={id} note={note} zuAnfangs={zu.zu} />;
}

function NotizEditor({ note, zuAnfangs }: { note: Note; zuAnfangs: string[] }) {
  const { id } = note;
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { abschnitt, q: gesucht } = useLocalSearchParams<{ abschnitt?: string; q?: string }>();
  const updateNote = useUpdateNote();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const createTask = useCreateTask();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const createChat = useCreateChat();
  const { data: tasks } = useTasks();
  const { loese, oeffne } = useVerweise();
  const anhang = useAnhang(id);
  const hatSchluessel = useSettings((s) => s.geminiApiKey.length > 0);

  const feld = useRef<NotizFeldGriff>(null);
  const [anfang] = useState(note.body);
  const [stand, setStand] = useState<FeldStand>(LEERER_STAND);
  const [wahl, setWahl] = useState<Wahl | null>(null);
  const wahlGriff = useRef<NotizWahlGriff>(null);
  const [zu, setZu] = useState(zuAnfangs);
  const [fenster, setFenster] = useState<'zuweisen' | 'mehr' | 'anhang' | 'verschieben' | null>(null);
  const [suche, setSuche] = useState<string | null>(gesucht ?? null);

  // ——— Sichern ———
  // `gesichert`: der Stand, den Editor und Bestand zuletzt gemeinsam hatten.
  // `aktuell`: was gerade im Feld steht.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aktuell = useRef(note.body);
  const gesichert = useRef(note.body);
  // Alles, was dieser Editor selbst geschrieben hat: kommt es verspätet zurück,
  // ist es keine fremde Änderung.
  const eigene = useRef(new Set<string>());
  const geloescht = useRef(false);

  const sichern = (): Promise<unknown> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (geloescht.current || aktuell.current === gesichert.current) return Promise.resolve();
    gesichert.current = aktuell.current;
    eigene.current.add(aktuell.current);
    return updateNote.mutateAsync({ id, patch: { body: aktuell.current } });
  };
  const onAendern = (body: string) => {
    aktuell.current = body;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void sichern(), AUTOSAVE_MS);
  };
  useBeimVerlassen(() => {
    if (aktuell.current !== gesichert.current && !geloescht.current) rettungMerken('notiz', id, aktuell.current);
    void sichern();
  });
  const beimGehen = useRef(() => {});
  useEffect(() => {
    beimGehen.current = () => {
      // Angelegt und nie beschrieben: räumt sich selbst weg, sonst sammeln sich
      // leere Zeilen. Mit einem Anhang ist sie nicht leer.
      if (!geloescht.current && !aktuell.current.trim() && !gesichert.current.trim() && !hatAnhang) deleteNote.mutate(id);
      else void sichern();
    };
  });
  useEffect(() => () => beimGehen.current(), []);

  // Dieselbe Notiz woanders geändert (anderes Gerät, Assistent, eine verknüpfte
  // Aufgabe): übernehmen. Steht hier Ungesichertes, kommt beides zusammen.
  const gespeichert = note.body;
  useEffect(() => {
    if (gespeichert === gesichert.current || eigene.current.has(gespeichert)) return;
    const offen = aktuell.current !== gesichert.current;
    const text = offen ? beideTexte(aktuell.current, gespeichert, gesichert.current) : gespeichert;
    gesichert.current = gespeichert;
    aktuell.current = text;
    // Ab jetzt gilt der neue Stand; dieselbe alte Fassung könnte von woanders
    // wiederkommen (Rückgängig) und ist dann gemeint.
    eigene.current.clear();
    feld.current?.setze(text);
  }, [gespeichert]);

  // ——— Verknüpfungen ———
  useEffect(() => {
    if (abschnitt) feld.current?.zuAbschnitt(abschnitt);
  }, [abschnitt]);

  const oeffneZiel = (ziel: string) => {
    void sichern();
    hapticSelect();
    const eigen = `${zielText({ art: 'notiz', id })}#`;
    if (ziel.startsWith(eigen)) feld.current?.zuAbschnitt(decodeURIComponent(ziel.slice(eigen.length)));
    else oeffne(ziel);
  };

  const onAufgabe = (taskId: string): boolean => {
    const t = (tasks ?? []).find((x) => x.id === taskId);
    if (!t) return false;
    // Erst der Text, dann die Aufgabe: der Haken folgt ihr.
    void sichern().then(() => (t.completedAt ? reopen.mutate(t.id) : complete.mutate(t)));
    return true;
  };

  const neueAufgabe = (title: string) => {
    const quelle = noteTitle(aktuell.current) || 'Notiz';
    // Dieselbe Liste, Person und derselbe Termin wie die Notiz.
    return createTask.mutateAsync({
      listId: note.listId ?? 'default',
      personId: note.personId ?? null,
      eventId: note.eventId ?? null,
      title,
      note: `Aus der Notiz „${quelle}“`,
    });
  };

  const alsAufgabe = async () => {
    const text = feld.current?.punkt();
    if (!text) return;
    const t = await neueAufgabe(text);
    if (!feld.current?.punktWird(text, zielText({ art: 'aufgabe', id: t.id }), t.title)) return;
    hapticSuccess();
    await sichern();
    const verweis = alsVerweis({ art: 'aufgabe', id: t.id }, t.title);
    rememberUndo(`„${t.title}“ ist jetzt auch eine Aufgabe`, async () => {
      const da = (await getNoteRepository().getAll()).find((n) => n.id === id);
      if (da?.body.includes(verweis)) await updateNote.mutateAsync({ id, patch: { body: da.body.replace(verweis, () => text) } });
      await getTaskRepository().update(t.id, { deletedAt: new Date().toISOString() });
      // Stößt das Auffrischen der Aufgaben an.
      await reopen.mutateAsync(t.id);
    });
  };

  const waehle = async (v: Vorschlag) => {
    hapticSelect();
    if (v.art === 'tag') feld.current?.waehle({ tag: v.tag });
    else if (v.art === 'neueNotiz') {
      const n = await createNote.mutateAsync({ body: v.titel, folderId: note.folderId ?? null });
      feld.current?.waehle({ ziel: zielText({ art: 'notiz', id: n.id }), titel: v.titel });
    } else if (v.art === 'neueAufgabe') {
      const t = await neueAufgabe(v.titel);
      feld.current?.waehle({ ziel: zielText({ art: 'aufgabe', id: t.id }), titel: t.title });
    } else if ('ziel' in v) feld.current?.waehle({ ziel: v.ziel, titel: v.titel });
  };

  // ——— Ringsum ———
  const anhaenge = anhangVon(id);
  const { data: fotos } = useEventPhotos(anhaenge);
  const { data: alleDokumente } = useDocuments();
  const mitFotos = (fotos ?? []).length > 0;
  const mitDokumenten = (alleDokumente ?? []).some((d) => d.eventId === anhaenge);
  const hatAnhang = mitFotos || mitDokumenten;
  const erwaehnen = useErwaehnungen({ art: 'notiz', id }).filter((n) => n.id !== id);

  // Am Schreibtisch sucht ⌘F in der Notiz, nicht in der Seite.
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const taste = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'f') return;
      e.preventDefault();
      setSuche((s) => s ?? '');
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, []);
  const sucheTun = useCallback((q: string) => feld.current?.suche(q) ?? 0, []);
  const zeigeTun = useCallback((n: number) => feld.current?.zeige(n), []);

  // Löschen = Papierkorb (30 Tage, bei den Notizen wiederherstellbar).
  const loeschen = () => {
    void sichern();
    geloescht.current = true;
    updateNote.mutate({ id, patch: { deletedAt: new Date().toISOString() } });
    rememberUndo('Notiz in den Papierkorb gelegt', () => updateNote.mutate({ id, patch: { deletedAt: null } }));
    zurueck(router);
  };
  const teilen = async (markdown: boolean) => {
    const body = aktuell.current.trim();
    if (!body) return;
    if (!markdown) return shareText(noteToShareText(body), noteShareTitle(body));
    if (Platform.OS !== 'web') return shareText(alsMarkdown(body), noteShareTitle(body));
    try {
      await navigator.clipboard.writeText(alsMarkdown(body));
      melde('Als Markdown kopiert');
    } catch {
      melde('Der Browser erlaubt das Kopieren hier nicht');
    }
  };
  const befehl = (b: Befehl) => {
    setFenster(null);
    feld.current?.befehl(b);
  };

  const bearbeitet = new Date(note.updatedAt).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const knopf = { padding: Spacing.sm + 2 };

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={SPALTE}>
        <View style={{ paddingTop: insets.top + Spacing.sm, paddingHorizontal: Spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <PressableScale
            accessibilityLabel="Zurück"
            onPress={() => {
              void sichern();
              zurueck(router);
            }}
            style={knopf}
          >
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <Type variant="caption" tone="text3" tabular numberOfLines={1} style={{ flexShrink: 1 }}>{bearbeitet}</Type>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {MIT_TASTATUR && stand.fokus ? (
              <PressableScale
                accessibilityLabel="Fertig — Tastatur schließen"
                onPress={() => {
                  void sichern();
                  feld.current?.blur();
                }}
                style={{ paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md }}
              >
                <Type variant="label" tone="teal">Fertig</Type>
              </PressableScale>
            ) : (
              <>
                {/* Der Assistent liest und ändert diese Notiz (nur mit Schlüssel). */}
                {hatSchluessel && (
                  <PressableScale
                    accessibilityLabel="Assistent zu dieser Notiz fragen"
                    onPress={() => {
                      void sichern();
                      hapticSelect();
                      createChat.mutate(
                        { title: aktuell.current.trim() ? noteTitle(aktuell.current) : 'Notiz', noteId: id, listId: note.listId ?? null, personId: note.personId ?? null },
                        { onSuccess: (c) => router.push(`/chat/${c.id}`) },
                      );
                    }}
                    style={knopf}
                  >
                    <Sparkles size={20} color={colors.text3} strokeWidth={2} />
                  </PressableScale>
                )}
                <PressableScale
                  accessibilityLabel={note.pinned ? 'Notiz lösen' : 'Notiz anheften'}
                  onPress={() => {
                    hapticSelect();
                    updateNote.mutate({ id, patch: { pinned: !note.pinned } });
                  }}
                  style={knopf}
                >
                  <Pin size={20} color={note.pinned ? colors.teal : colors.text3} fill={note.pinned ? colors.teal : 'none'} strokeWidth={2} />
                </PressableScale>
                <PressableScale accessibilityLabel="Notiz teilen" onPress={() => void teilen(false)} style={knopf}>
                  <Share2 size={20} color={colors.text3} strokeWidth={2} />
                </PressableScale>
              </>
            )}
            <PressableScale
              accessibilityLabel="Weitere Aktionen"
              onPress={() => {
                void sichern();
                hapticSelect();
                setFenster('mehr');
              }}
              style={knopf}
            >
              <MoreHorizontal size={20} color={colors.text3} strokeWidth={2} />
            </PressableScale>
          </View>
        </View>

        {suche !== null ? (
          <NotizSuche anfang={suche} suche={sucheTun} zeige={zeigeTun} onClose={() => setSuche(null)} />
        ) : (
          <Verweise bezuege={note} onAendern={(patch) => updateNote.mutate({ id, patch })} vorOeffnen={() => void sichern()} />
        )}

        <View
          style={{ flex: 1, marginTop: Spacing.sm, marginHorizontal: Spacing.md, borderRadius: R.lg, backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            // Ziehen klappt die Tastatur zu; halb offen gezogen holte iOS sie zurück
            // und sprang ans Ende der Notiz.
            {...rollenKlapptZu}
            alwaysBounceVertical
            contentContainerStyle={{ flexGrow: 1, paddingBottom: Spacing.md }}
          >
            <NotizFeld
              ref={feld}
              anfang={anfang}
              autoFocus={anfang.trim() === ''}
              onAendern={onAendern}
              onStand={setStand}
              onWahl={setWahl}
              wahlTaste={(t) => wahlGriff.current?.taste(t) ?? false}
              loese={loese}
              onZiel={oeffneZiel}
              onTag={(t) => {
                void sichern();
                hapticSelect();
                router.push(`/tag/${encodeURIComponent(t)}` as never);
              }}
              onAufgabe={onAufgabe}
              onDateien={(d) => void anhang.dateien(d)}
              zu={zu}
              onZu={(z) => {
                setZu(z);
                void merkeZugeklappt(id, z);
              }}
            />

            {hatAnhang && (
              <Teil>
                {mitFotos && <PhotoStrip eventId={anhaenge} titel="Fotos" randAusgleich={Spacing.lg} />}
                {mitDokumenten && <DocumentStrip eventId={anhaenge} />}
              </Teil>
            )}
            {erwaehnen.length > 0 && (
              <Teil>
                <View style={{ gap: Spacing.xs }}>
                  <Type variant="eyebrow" tone="text3">Erwähnt in</Type>
                  <ErwaehntZeilen notes={erwaehnen} onOeffnen={(n) => oeffneZiel(zielText({ art: 'notiz', id: n }))} />
                </View>
              </Teil>
            )}
            {hatSchluessel && (
              <Teil>
                <LinkedChats noteId={id} title={noteTitle(note.body)} onNavigate={() => void sichern()} />
              </Teil>
            )}
          </ScrollView>
        </View>

        {wahl && <NotizWahl ref={wahlGriff} wahl={wahl} noteId={id} onWahl={(v) => void waehle(v)} />}
        <View {...({ dataSet: { schwebt: '' } } as object)} style={{ paddingTop: Spacing.xs, paddingHorizontal: Spacing.md, paddingBottom: Math.max(insets.bottom, Spacing.sm) }}>
          <NotizLeiste stand={stand} onBefehl={befehl} onAnhang={() => setFenster('anhang')} onAufgabe={() => void alsAufgabe()} />
        </View>
      </KeyboardAvoidingView>
      <KeyboardDoneBar />

      {fenster === 'zuweisen' && <NoteLinkSheet noteId={id} onClose={() => setFenster(null)} />}
      {fenster === 'verschieben' && <VerschiebenSheet notizen={[note]} onClose={() => setFenster(null)} />}
      {fenster === 'anhang' && (
        <BottomSheet visible title="Anhängen" onClose={() => setFenster(null)}>
          <Aktionen>
            {photosAvailable && <AktionsZeile Icon={ImagePlus} label="Foto" onPress={() => { setFenster(null); void anhang.foto(); }} />}
            {documentsAvailable && <AktionsZeile Icon={FileText} label="Dokument" onPress={() => { setFenster(null); void anhang.dokument(); }} />}
          </Aktionen>
          <Type variant="caption" tone="text3" style={{ marginTop: Spacing.sm }}>Anhänge stehen am Ende der Notiz.</Type>
        </BottomSheet>
      )}
      {fenster === 'mehr' && (
        <BottomSheet visible title="Notiz" onClose={() => setFenster(null)}>
          <View style={{ gap: Spacing.md }}>
            <Aktionen>
              <AktionsZeile Icon={FolderInput} label="In Ordner verschieben" onPress={() => setFenster('verschieben')} />
              <AktionsZeile Icon={Link2} label="Mit Liste, Person oder Termin verknüpfen" onPress={() => setFenster('zuweisen')} />
              <AktionsZeile Icon={Search} label="In dieser Notiz suchen" onPress={() => { setFenster(null); setSuche(''); }} />
              <AktionsZeile Icon={Copy} label={Platform.OS === 'web' ? 'Als Markdown kopieren' : 'Als Markdown teilen'} onPress={() => { setFenster(null); void teilen(true); }} />
            </Aktionen>
            {(stand.erledigte > 0 || (KANN_KLAPPEN && stand.ueberschriften > 0)) && (
              <Aktionen>
                {stand.erledigte > 0 && <AktionsZeile Icon={ListChecks} label="Erledigte nach unten" onPress={() => befehl('erledigteNachUnten')} />}
                {stand.erledigte > 0 && <AktionsZeile Icon={ListRestart} label="Alle wieder öffnen" onPress={() => befehl('alleOffen')} />}
                {stand.erledigte > 0 && <AktionsZeile Icon={ListX} label="Erledigte entfernen" onPress={() => befehl('erledigteWeg')} />}
                {KANN_KLAPPEN && stand.ueberschriften > 0 && zu.length < stand.ueberschriften && <AktionsZeile Icon={FoldVertical} label="Alle Abschnitte zuklappen" onPress={() => befehl('alleZu')} />}
                {KANN_KLAPPEN && zu.length > 0 && <AktionsZeile Icon={UnfoldVertical} label="Alle Abschnitte aufklappen" onPress={() => befehl('alleAuf')} />}
              </Aktionen>
            )}
            <Aktionen>
              <AktionsZeile Icon={Trash2} label="In den Papierkorb legen" gefahr onPress={() => { setFenster(null); loeschen(); }} />
            </Aktionen>
          </View>
        </BottomSheet>
      )}
    </View>
  );
}

function Teil({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  return <View style={{ borderTopWidth: 1, borderTopColor: colors.border, marginTop: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, gap: Spacing.md }}>{children}</View>;
}
