// suche.tsx — Suche über alles (Fahrplan §3.7): Aufgaben (Titel + Notiz,
// offen wie erledigt), Listen, Notizen, Dokumente, Chats und Abendbetrachtung.
// Live-Filter, Treffer öffnen den Editor. Bereichs-Chips grenzen die Suche ein;
// ohne Eingabe zeigt die Seite die zuletzt gesuchten Begriffe.
import { useRouter } from 'expo-router';
import { CalendarDays, FileText, Folder, FolderSearch, Hash, History, MoonStar, NotebookPen, Search, Sparkles, UserRound } from 'lucide-react-native';
import React, { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { BuchungZeile } from '@/components/haushalt/BuchungZeile';
import { Chip } from '@/components/Chip';
import { Glass } from '@/components/Glass';
import { GlassPanel } from '@/components/GlassPanel';
import { Highlighted } from '@/components/Highlighted';
import { listIcon } from '@/components/listMeta';
import { Nachschub } from '@/components/Nachschub';
import { PressableScale } from '@/components/PressableScale';
import { RescheduleSheet } from '@/components/RescheduleSheet';
import { Reveal } from '@/components/Reveal';
import { Screen } from '@/components/Screen';
import { Seam } from '@/components/Seam';
import { EmptyState } from '@/components/StateView';
import { TaskEditorSheet } from '@/components/TaskEditorSheet';
import { TaskQuickSheet } from '@/components/TaskQuickSheet';
import { TaskRow } from '@/components/TaskRow';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { useAllChatMessages, useChats } from '@/data/chatQueries';
import { useBuchungen } from '@/data/haushaltQueries';
import { usePeople } from '@/data/personQueries';
import { useDocuments } from '@/data/documentQueries';
import { useFolders } from '@/data/folderQueries';
import { useJournal } from '@/data/journalQueries';
import { useNotes } from '@/data/noteQueries';
import { useCompleteTask, useLists, useReopenTask, useTasks } from '@/data/queries';
import type { Task } from '@/data/types';
import { useDeviceEvents } from '@/data/calendarQueries';
import { naechsteVorkommen } from '@/lib/calendarLogic';
import { addDays, formatDueDate, toDateStr } from '@/lib/dates';
import { type DeviceEvent, hasCalendarPermission, kalenderOhneFrage } from '@/lib/deviceCalendar';
import { terminWeg } from '@/lib/terminWeg';
import { openDocument } from '@/lib/documents';
import { feiertageSuchen } from '@/lib/feiertage';
import { geburtstagText } from '@/lib/geburtstage';
import { alleVorkommen, betragFeld, bilanz, einMal, euro, kategorieVon } from '@/lib/haushalt';
import { hapticSelect } from '@/lib/haptics';
import { aufteilen, useNachschub } from '@/lib/nachschub';
import { noteMatchLine, noteTitle, notizPasst } from '@/lib/noteLogic';
import { notizZuAnhang, ordnerPfad } from '@/lib/ordnerLogic';
import { alleTags } from '@/lib/tags';
import { taskMatchesQuery } from '@/lib/taskFilters';
import { webNoOutline } from '@/theme/layout';
import { useColors } from '@/theme/ThemeProvider';
import { useListenTon } from '@/theme/useListenTon';
import { useSettings } from '@/theme/settings.store';
import { Spacing, T } from '@/theme/theme.tokens';
import { useToday } from '@/lib/useToday';

/** Bereichs-Filter: „Alle" oder genau ein Bereich. */
type Scope = 'alle' | 'aufgaben' | 'termine' | 'listen' | 'personen' | 'ordner' | 'notizen' | 'dokumente' | 'haushalt' | 'chats' | 'abend';
const SCOPES: { value: Scope; label: string }[] = [
  { value: 'alle', label: 'Alle' },
  { value: 'aufgaben', label: 'Aufgaben' },
  { value: 'termine', label: 'Termine' },
  { value: 'listen', label: 'Listen' },
  { value: 'personen', label: 'Personen' },
  { value: 'ordner', label: 'Ordner und Tags' },
  { value: 'notizen', label: 'Notizen' },
  { value: 'dokumente', label: 'Dokumente' },
  { value: 'haushalt', label: 'Haushaltsbuch' },
  { value: 'chats', label: 'Chats' },
  { value: 'abend', label: 'Abendbetrachtung' },
];

export default function SucheScreen() {
  const colors = useColors();
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const { data: notes } = useNotes();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('alle');
  const text = query.trim();
  // Das Feld geht vor: gesucht wird, sobald zwischen zwei Buchstaben Luft ist.
  const gesucht = useDeferredValue(text);

  const recentSearches = useSettings((s) => s.recentSearches);
  const addRecentSearch = useSettings((s) => s.addRecentSearch);
  const clearRecentSearches = useSettings((s) => s.clearRecentSearches);

  return (
    // Tastatur-Insets: lange Trefferlisten bleiben bei offener Tastatur scrollbar.
    <Screen automaticallyAdjustKeyboardInsets>
      <Reveal>
        <View style={{ gap: Spacing.xs }}>
          <Type variant="title">Suche</Type>
          {/* Ruhige Zähl-Zeile — dieselbe Stimme wie die Tages-Bilanz auf Heute.
              Sie sagt, WIE VIEL da ist, nicht was durchsucht wird: bis v1.78
              endete sie auf „durchsuchbar" und nannte drei von sieben
              Bereichen — Personen, Dokumente, Chats und die Abendbetrachtung
              fehlten, obwohl die Suche sie führt. Was durchsucht wird, steht
              ohnehin im leeren Zustand darunter. */}
          <Type variant="caption" tone="text3" tabular>
            {(() => {
              const noteCount = (notes ?? []).filter((n) => n.deletedAt === null).length;
              return `${(tasks ?? []).length} ${(tasks ?? []).length === 1 ? 'Aufgabe' : 'Aufgaben'} · ${(lists ?? []).length} ${(lists ?? []).length === 1 ? 'Liste' : 'Listen'} · ${noteCount} ${noteCount === 1 ? 'Notiz' : 'Notizen'}`;
            })()}
          </Type>
        </View>
      </Reveal>

      <Reveal delay={60}>
        <Glass
          variant="pill"
          style={{ borderColor: colors.border2 }}
          contentStyle={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: Spacing.sm + 2, paddingHorizontal: Spacing.md }}
        >
          <Search size={17} color={colors.text3} strokeWidth={2.2} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Aufgaben, Termine, Notizen…"
            placeholderTextColor={colors.text3}
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() => addRecentSearch(query)}
            accessibilityLabel="Suchbegriff"
            style={[{ flex: 1, fontSize: T.md, color: colors.text, paddingVertical: 2 }, webNoOutline]}
          />
        </Glass>
      </Reveal>

      {/* Ohne Eingabe: die zuletzt gesuchten Begriffe — oder eine stille Einladung. */}
      {text === '' && (
        <Reveal delay={90} ruhig>
          <GlassPanel>
            {recentSearches.length > 0 ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Type variant="eyebrow" tone="text3">Zuletzt gesucht</Type>
                  <PressableScale
                    accessibilityLabel="Zuletzt gesuchte Begriffe löschen"
                    onPress={() => {
                      hapticSelect();
                      clearRecentSearches();
                    }}
                  >
                    <Type variant="caption" tone="text3">Löschen</Type>
                  </PressableScale>
                </View>
                <View style={{ marginTop: Spacing.xs }}>
                  {recentSearches.map((r) => (
                    <PressableScale
                      key={r}
                      accessibilityLabel={`Nach „${r}" suchen`}
                      onPress={() => setQuery(r)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                    >
                      <History size={16} color={colors.text3} strokeWidth={2} />
                      <Type variant="body" tone="text2">{r}</Type>
                    </PressableScale>
                  ))}
                </View>
              </>
            ) : (
              <EmptyState
                icon={<Search size={20} color={colors.teal} strokeWidth={2} />}
                title="Alles auffindbar"
                body="Ein Begriff genügt — durchsucht werden Aufgaben, Termine, Listen, Personen, Ordner, Tags, Notizen, Dokumente, das Haushaltsbuch, Chats und die Abendbetrachtung."
              />
            )}
          </GlassPanel>
        </Reveal>
      )}

      {text !== '' && gesucht !== '' && <Treffer text={gesucht} scope={scope} setScope={setScope} />}
    </Screen>
  );
}

/** Alles, was zu einem Begriff passt. Eigenes Bauteil, damit ein Buchstabe im Feld
 *  nicht jede Trefferzeile neu zeichnet. */
const Treffer = memo(function Treffer({ text, scope, setScope }: { text: string; scope: Scope; setScope: (s: Scope) => void }) {
  const colors = useColors();
  const ton = useListenTon();
  const router = useRouter();
  const { data: tasks } = useTasks();
  const { data: lists } = useLists();
  const { data: notes } = useNotes();
  const { data: people } = usePeople();
  const complete = useCompleteTask();
  const reopen = useReopenTask();
  const [editorTask, setEditorTask] = useState<Task | null>(null);
  const [rescheduleTask, setRescheduleTask] = useState<Task | null>(null);
  const [quickTask, setQuickTask] = useState<Task | null>(null);

  const addRecentSearch = useSettings((s) => s.addRecentSearch);
  /** Beim Öffnen eines Treffers den Begriff still in „Zuletzt gesucht" merken. */
  const remember = () => addRecentSearch(text);

  const today = useToday();
  const listById = useMemo(() => new Map((lists ?? []).map((l) => [l.id, l])), [lists]);
  const q = text.toLowerCase();
  const inScope = (s: Scope) => scope === 'alle' || scope === s;

  const taskHitsAlle = useMemo(() => {
    if (!q) return [];
    // Volltext (Titel, Notiz, Tags, Unteraufgaben) — reine Logik in taskFilters.
    return (tasks ?? [])
      .filter((t) => taskMatchesQuery(t, q))
      .sort((a, b) => Number(a.completedAt !== null) - Number(b.completedAt !== null));
  }, [tasks, q]);

  const listHitsAlle = useMemo(() => {
    if (!q) return [];
    return (lists ?? []).filter((l) => l.name.toLowerCase().includes(q) || (l.goal ?? '').toLowerCase().includes(q));
  }, [lists, q]);

  // Personen: Name UND Notiz - „Dachdecker“ findet sie auch, wenn sie
  // „Herr Brandt“ heißt und das Gewerbe nur in der Notiz steht.
  const personHitsAlle = useMemo(() => {
    if (!q) return [];
    return (people ?? []).filter((p) => p.name.toLowerCase().includes(q) || (p.note ?? '').toLowerCase().includes(q) || (!!p.geburtstag && (/^(geburtstag|birthday)/.test(q) || geburtstagText(p.geburtstag).startsWith(q))));
  }, [people, q]);

  // Termine: ein Jahr zurück, ein Jahr voraus; eine Serie zählt einmal.
  const [calGranted, setCalGranted] = useState(kalenderOhneFrage);
  useEffect(() => {
    void hasCalendarPermission().then(setCalGranted);
  }, []);
  const { data: events } = useDeviceEvents(addDays(today, -365), addDays(today, 365), calGranted && q.length > 0);
  const terminHitsAlle = useMemo(() => {
    if (!q) return [];
    const passt = (e: DeviceEvent) => [e.title, e.location, e.notes].some((x) => (x ?? '').toLowerCase().includes(q));
    // Was kommt, vor dem, was war — und Vergangenes vom Jüngsten an.
    const alle = naechsteVorkommen((events ?? []).filter(passt), today);
    const kommt = alle.filter((e) => toDateStr(e.end) >= today);
    return [...kommt, ...alle.filter((e) => toDateStr(e.end) < today).reverse()];
  }, [events, q, today]);

  // Ein Feiertag ist kein Termin, aber man sucht ihn an derselben Stelle.
  const mitFeiertagen = useSettings((s) => s.feiertage);
  const feiertagHitsAlle = useMemo(() => (q && mitFeiertagen ? feiertageSuchen(q, today) : []), [q, today, mitFeiertagen]);

  const noteHitsAlle = useMemo(() => {
    if (!q) return [];
    return (notes ?? []).filter((n) => n.deletedAt === null && notizPasst(n.body, q));
  }, [notes, q]);

  const { data: folders } = useFolders();
  const ordnerHitsAlle = useMemo(() => (q ? (folders ?? []).filter((f) => f.name.toLowerCase().includes(q)) : []), [folders, q]);
  const tagHitsAlle = useMemo(() => {
    const wort = q.replace(/^#/, '');
    return wort ? alleTags(notes ?? [], tasks ?? []).filter((t) => t.tag.includes(wort)) : [];
  }, [notes, tasks, q]);

  // Dokumente: Dateinamen durchsuchbar, Tippen öffnet die iOS-Vorschau.
  const { data: docs } = useDocuments();
  const docHitsAlle = useMemo(() => {
    if (!q) return [];
    return (docs ?? []).filter((d) => d.name.toLowerCase().includes(q));
  }, [docs, q]);

  const { data: journalEntries } = useJournal();
  const journalHitsAlle = useMemo(() => {
    if (!q) return [];
    return (journalEntries ?? []).filter((e) => e.text.toLowerCase().includes(q));
  }, [journalEntries, q]);

  // Haushaltsbuch: Titel, Notiz, Kategorie und Betrag („12,50“). Eine Serie zählt einmal.
  const haushalt = useSettings((s) => s.haushalt);
  const kategorien = useSettings((s) => s.haushaltKategorien);
  const { data: buchungen } = useBuchungen();
  const { buchungHitsAlle, buchungSumme } = useMemo(() => {
    if (!q || !haushalt) return { buchungHitsAlle: [], buchungSumme: 0 };
    const treffer = (buchungen ?? []).filter(
      (b) => [b.titel, b.notiz ?? '', kategorieVon(kategorien, b).name].some((x) => x.toLowerCase().includes(q)) || (/^\d+([.,]\d+)?$/.test(q) && betragFeld(b.betrag).startsWith(q.replace('.', ','))),
    );
    return {
      buchungHitsAlle: treffer.map((b) => einMal(b, today)).filter((v) => v !== null).sort((a, b) => (a.tag < b.tag ? 1 : -1)),
      buchungSumme: bilanz(alleVorkommen(treffer, '1900-01-01', today)).aus,
    };
  }, [buchungen, kategorien, haushalt, q, today]);

  const { data: chats } = useChats();
  const { data: allChatMessages } = useAllChatMessages();
  const chatHitsAlle = useMemo(() => {
    if (!q) return [];
    const matchingChatIds = new Set(
      (allChatMessages ?? []).filter((m) => m.content.toLowerCase().includes(q)).map((m) => m.chatId),
    );
    return (chats ?? [])
      .filter((c) => c.deletedAt === null && (c.title.toLowerCase().includes(q) || matchingChatIds.has(c.id)));
  }, [chats, allChatMessages, q]);

  // Erst gesucht, dann gefiltert. Bis v1.77 rechnete jede Trefferliste den
  // Bereich schon mit ein und lieferte sonst nichts — damit ließ sich nicht
  // sagen, WIE VIEL in den anderen Bereichen läge, und die Chip-Reihe musste
  // alle acht Bereiche anbieten, auch die leeren.
  //
  // Die Kappung sitzt HIER, nicht in den Memos: sonst zählte der Chip nur bis
  // zur Kappungsgrenze mit („Notizen 30", obwohl 87 passen). Gezeigt wird
  // weiterhin dieselbe Menge wie vorher.
  const gesamt = {
    listen: inScope('listen') ? listHitsAlle : [],
    personen: inScope('personen') ? personHitsAlle : [],
    aufgaben: inScope('aufgaben') ? taskHitsAlle.slice(0, 50) : [],
    termine: inScope('termine') ? terminHitsAlle.slice(0, 30) : [],
    feiertage: inScope('termine') ? feiertagHitsAlle : [],
    ordner: inScope('ordner') ? ordnerHitsAlle : [],
    tags: inScope('ordner') ? tagHitsAlle.slice(0, scope === 'ordner' ? 50 : 6) : [],
    notizen: inScope('notizen') ? noteHitsAlle.slice(0, 30) : [],
    dokumente: inScope('dokumente') ? docHitsAlle.slice(0, 20) : [],
    haushalt: inScope('haushalt') ? buchungHitsAlle.slice(0, scope === 'haushalt' ? 100 : 10) : [],
    chats: inScope('chats') ? chatHitsAlle.slice(0, 20) : [],
    abend: inScope('abend') ? journalHitsAlle.slice(0, 20) : [],
  };
  // In der Reihenfolge, in der sie unten stehen: der Rest kommt beim Hinrollen.
  const { zahl, mehr } = useNachschub(Object.values(gesamt).reduce((n, l) => n + l.length, 0), `${scope} ${q}`);
  const [listHits, personHits, taskHits, terminHits, feiertagHits, ordnerHits, tagHits, noteHits, docHits, buchungHits, chatHits, journalHits] = aufteilen(
    zahl, gesamt.listen, gesamt.personen, gesamt.aufgaben, gesamt.termine, gesamt.feiertage, gesamt.ordner, gesamt.tags, gesamt.notizen, gesamt.dokumente, gesamt.haushalt, gesamt.chats, gesamt.abend,
  );

  /** Wie viel liegt in jedem Bereich? Grundlage der Chip-Reihe. */
  const proBereich = useMemo(() => {
    const m = new Map<Scope, number>();
    m.set('aufgaben', taskHitsAlle.length);
    m.set('termine', terminHitsAlle.length + feiertagHitsAlle.length);
    m.set('listen', listHitsAlle.length);
    m.set('personen', personHitsAlle.length);
    m.set('ordner', ordnerHitsAlle.length + tagHitsAlle.length);
    m.set('notizen', noteHitsAlle.length);
    m.set('dokumente', docHitsAlle.length);
    m.set('haushalt', buchungHitsAlle.length);
    m.set('abend', journalHitsAlle.length);
    m.set('chats', chatHitsAlle.length);
    return m;
  }, [taskHitsAlle, terminHitsAlle, feiertagHitsAlle, listHitsAlle, personHitsAlle, ordnerHitsAlle, tagHitsAlle, noteHitsAlle, docHitsAlle, buchungHitsAlle, journalHitsAlle, chatHitsAlle]);

  /**
   * Nur Bereiche, in denen wirklich etwas liegt — mit Anzahl. Eine Reihe aus
   * acht Chips über einem leeren Bildschirm war Zierde: sie sagte nichts, außer
   * dass es Bereiche gibt. Jetzt sagt sie, WO die Treffer sind, und
   * verschwindet, solange nichts getippt ist.
   */
  const bereiche = useMemo(
    () => SCOPES.filter((s) => s.value === 'alle' || (proBereich.get(s.value) ?? 0) > 0),
    [proBereich],
  );

  // Der erste Abschnitt mit Treffern steht ohne Trenner da — in der
  // Reihenfolge, in der sie unten stehen.
  const erster = (
    [
      ['listen', listHits], ['personen', personHits], ['aufgaben', taskHits], ['termine', [...terminHits, ...feiertagHits]],
      ['ordner', [...ordnerHits, ...tagHits]], ['notizen', noteHits], ['dokumente', docHits], ['haushalt', buchungHits], ['chats', chatHits], ['abend', journalHits],
    ] as [Scope, unknown[]][]
  ).find(([, treffer]) => treffer.length > 0)?.[0];
  const trenner = (bereich: Scope) => erster !== bereich && <Seam marginVertical={Spacing.md} />;

  const toggle = (task: Task) => (next: boolean) => {
    if (next) complete.mutate(task);
    else reopen.mutate(task.id);
  };

  return (
    <>
      {/* Bereichs-Chips: „Alle" oder ein Bereich — nochmal tippen hebt auf.
          Seit v1.78.0 erst NACH der Eingabe, und nur für Bereiche mit
          Treffern, mit deren Anzahl. Vorher standen alle acht immer da, auch
          über einem leeren Bildschirm: eine scrollende Reihe, die nichts sagte
          außer „es gibt Bereiche". Bleibt nur ein einziger Bereich übrig, wäre
          selbst der Chip überflüssig — dann sagt schon die Überschrift darunter,
          worum es geht (`bereiche.length > 2`, denn „Alle" zählt mit).

          Falls die Reihe wieder breiter wird als der Bildschirm: sie muss bis
          an die ECHTE Kante reichen. Der Screen setzt lg-Padding, und ohne das
          negative Gegenstück endete sie 24 px vor dem Rand — der letzte Chip
          war mittendrin abgeschnitten und daneben stand ein leerer Streifen.
          Das liest sich wie ein Fehler, nicht wie „hier geht es weiter". */}
      {bereiche.length > 2 && (
        <Reveal delay={75}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginHorizontal: -Spacing.lg }}
            contentContainerStyle={{ gap: Spacing.sm, paddingHorizontal: Spacing.lg }}
          >
            {bereiche.map((s) => (
              <Chip
                key={s.value}
                label={s.value === 'alle' ? s.label : `${s.label} ${proBereich.get(s.value) ?? 0}`}
                active={scope === s.value}
                onPress={() => {
                  hapticSelect();
                  setScope(scope === s.value && s.value !== 'alle' ? 'alle' : s.value);
                }}
              />
            ))}
          </ScrollView>
        </Reveal>
      )}

      <Reveal delay={90} ruhig>
        <GlassPanel>
          {!erster ? (
            <EmptyState
              icon={<Search size={20} color={colors.teal} strokeWidth={2} />}
              title="Keine Treffer"
              body={
                scope === 'alle'
                  ? `Nichts zu „${text}" gefunden.`
                  : `Nichts zu „${text}" in diesem Bereich — „Alle" sucht überall.`
              }
            />
          ) : (
            <>
              {listHits.length > 0 && (
                <>
                  <Type variant="eyebrow" tone="text3">Listen</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {listHits.map((l) => {
                      const Icon = listIcon(l.icon);
                      return (
                        <PressableScale
                          key={l.id}
                          accessibilityLabel={`Liste ${l.name} öffnen`}
                          onPress={() => {
                            remember();
                            router.push(`/liste/${l.id}`);
                          }}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                        >
                          <Icon size={18} color={ton(l.color)} strokeWidth={2} />
                          <View style={{ flex: 1 }}>
                            <Type variant="body" numberOfLines={1}><Highlighted text={l.name} query={q} /></Type>
                            {l.goal && <Type variant="caption" tone="text3" numberOfLines={1}><Highlighted text={l.goal} query={q} /></Type>}
                          </View>
                        </PressableScale>
                      );
                    })}
                  </View>
                </>
              )}
              {personHits.length > 0 && (
                <>
                  {trenner('personen')}
                  <Type variant="eyebrow" tone="text3">Personen</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {personHits.map((p) => (
                      <PressableScale
                        key={p.id}
                        accessibilityLabel={`Alles zu ${p.name} ansehen`}
                        onPress={() => {
                          remember();
                          router.push(`/person/${p.id}`);
                        }}
                        pressedScale={0.99}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                      >
                        <UserRound size={16} color={colors.text3} strokeWidth={2} />
                        <View style={{ flex: 1 }}>
                          <Type variant="body" numberOfLines={1}>
                            <Highlighted text={p.name} query={q} />
                          </Type>
                          {!!p.geburtstag && /^(geburtstag|birthday|\d)/.test(q) && (
                            <Type variant="caption" tone="text3" tabular>Geburtstag {geburtstagText(p.geburtstag)}</Type>
                          )}
                          {p.note && (
                            <Type variant="caption" tone="text3" numberOfLines={1}>
                              <Highlighted text={p.note} query={q} />
                            </Type>
                          )}
                        </View>
                      </PressableScale>
                    ))}
                  </View>
                </>
              )}
              {taskHits.length > 0 && (
                <>
                  {trenner('aufgaben')}
                  <Type variant="eyebrow" tone="text3">Aufgaben</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {taskHits.map((t) => (
                      <TaskRow
                        key={t.id}
                        task={t}
                        today={today}
                        list={t.listId !== 'default' ? listById.get(t.listId) : undefined}
                        highlight={q}
                        onToggle={toggle(t)}
                        onPress={() => {
                          remember();
                          setEditorTask(t);
                        }}
                        onReschedule={() => setRescheduleTask(t)}
                        onLongPress={() => setQuickTask(t)}
                      />
                    ))}
                  </View>
                </>
              )}
              {terminHits.length + feiertagHits.length > 0 && (
                <>
                  {trenner('termine')}
                  <Type variant="eyebrow" tone="text3">Termine</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {terminHits.map((e) => (
                      <PressableScale
                        key={e.key}
                        accessibilityLabel={`Termin ${e.title} öffnen`}
                        onPress={() => {
                          remember();
                          router.push(terminWeg(e.id, toDateStr(e.start)));
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                      >
                        <CalendarDays size={18} color={colors.text3} strokeWidth={2} />
                        <View style={{ flex: 1, gap: 1 }}>
                          <Type variant="body" numberOfLines={1}><Highlighted text={e.title} query={q} /></Type>
                          <Type variant="caption" tone="text3" numberOfLines={1} tabular>
                            {`${formatDueDate(toDateStr(e.start), today)}${e.allDay ? '' : ` · ${e.start.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`}${e.location ? ` · ${e.location}` : ''}`}
                          </Type>
                        </View>
                      </PressableScale>
                    ))}
                    {feiertagHits.map((f) => (
                      <PressableScale
                        key={f.tag}
                        accessibilityLabel={`${f.name} im Kalender zeigen`}
                        onPress={() => {
                          remember();
                          router.push({ pathname: '/kalender', params: { tag: f.tag, n: String(Date.now()) } });
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                      >
                        <CalendarDays size={18} color={colors.teal} strokeWidth={2} />
                        <View style={{ flex: 1, gap: 1 }}>
                          <Type variant="body" numberOfLines={1}><Highlighted text={f.name} query={q} /></Type>
                          <Type variant="caption" tone="text3" tabular>{`${formatDueDate(f.tag, today)} · Feiertag`}</Type>
                        </View>
                      </PressableScale>
                    ))}
                  </View>
                </>
              )}
              {ordnerHits.length + tagHits.length > 0 && (
                <>
                  {trenner('ordner')}
                  <Type variant="eyebrow" tone="text3">Ordner und Tags</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {ordnerHits.map((f) => {
                      const Icon = f.smart ? FolderSearch : Folder;
                      const pfad = ordnerPfad(folders ?? [], f.parentId);
                      return (
                        <PressableScale
                          key={f.id}
                          accessibilityLabel={`Ordner ${f.name} öffnen`}
                          onPress={() => {
                            remember();
                            router.push(`/ordner/${f.id}`);
                          }}
                          pressedScale={0.99}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                        >
                          <Icon size={18} color={colors.text3} strokeWidth={2} />
                          <View style={{ flex: 1 }}>
                            <Type variant="body" numberOfLines={1}><Highlighted text={f.name} query={q} /></Type>
                            {pfad !== '' && <Type variant="caption" tone="text3" numberOfLines={1}>in {pfad}</Type>}
                          </View>
                        </PressableScale>
                      );
                    })}
                    {tagHits.map(({ tag, zahl }) => (
                      <PressableScale
                        key={`#${tag}`}
                        accessibilityLabel={`Alles mit #${tag}`}
                        onPress={() => {
                          remember();
                          router.push(`/tag/${encodeURIComponent(tag)}`);
                        }}
                        pressedScale={0.99}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                      >
                        <Hash size={18} color={colors.text3} strokeWidth={2} />
                        <Type variant="body" numberOfLines={1} style={{ flex: 1 }}><Highlighted text={tag} query={q.replace(/^#/, '')} /></Type>
                        <Type variant="caption" tone="text3" tabular>{zahl}</Type>
                      </PressableScale>
                    ))}
                  </View>
                </>
              )}
              {noteHits.length > 0 && (
                <>
                  {trenner('notizen')}
                  <Type variant="eyebrow" tone="text3">Notizen</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {noteHits.map((n) => {
                      // Die Zeile mit dem Treffer zeigen — nicht stur die Vorschau.
                      const matchLine = noteMatchLine(n.body, q);
                      return (
                        <PressableScale
                          key={n.id}
                          accessibilityLabel={`Notiz ${noteTitle(n.body)} öffnen`}
                          onPress={() => {
                            remember();
                            // Steht der Treffer im Text, ist er dort auch markiert.
                            router.push(matchLine.toLowerCase().includes(q) ? `/notiz/${n.id}?q=${encodeURIComponent(text)}` : `/notiz/${n.id}`);
                          }}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                        >
                          <NotebookPen size={18} color={colors.text3} strokeWidth={2} />
                          <View style={{ flex: 1, gap: 1 }}>
                            <Type variant="body" numberOfLines={1}>
                              <Highlighted text={noteTitle(n.body)} query={q} />
                            </Type>
                            {!!matchLine && (
                              <Type variant="caption" tone="text3" numberOfLines={1}>
                                <Highlighted text={matchLine} query={q} />
                              </Type>
                            )}
                          </View>
                        </PressableScale>
                      );
                    })}
                  </View>
                </>
              )}
              {docHits.length > 0 && (
                <>
                  {trenner('dokumente')}
                  <Type variant="eyebrow" tone="text3">Dokumente</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {docHits.map((d) => (
                      <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <PressableScale
                          accessibilityLabel={`Dokument ${d.name} öffnen`}
                          onPress={() => {
                            remember();
                            void openDocument(d.uri, d.name);
                          }}
                          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                        >
                          <FileText size={18} color={colors.text3} strokeWidth={2} />
                          <Type variant="body" numberOfLines={1} style={{ flex: 1 }}>
                            <Highlighted text={d.name} query={q} />
                          </Type>
                        </PressableScale>
                        <PressableScale
                          accessibilityLabel={`${notizZuAnhang(d.eventId) ? 'Notiz' : 'Termin'} zu ${d.name} öffnen`}
                          onPress={() => {
                            remember();
                            const notiz = notizZuAnhang(d.eventId);
                            router.push(notiz ? `/notiz/${notiz}` : terminWeg(d.eventId));
                          }}
                          style={{ padding: Spacing.sm }}
                        >
                          {notizZuAnhang(d.eventId) ? <NotebookPen size={18} color={colors.teal} strokeWidth={2} /> : <CalendarDays size={18} color={colors.teal} strokeWidth={2} />}
                        </PressableScale>
                      </View>
                    ))}
                  </View>
                </>
              )}
              {buchungHits.length > 0 && (
                <>
                  {trenner('haushalt')}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm }}>
                    <Type variant="eyebrow" tone="text3">Haushaltsbuch</Type>
                    {buchungSumme > 0 && <Type variant="caption" tone="text2" tabular>Bisher {euro(buchungSumme)}</Type>}
                  </View>
                  <View style={{ marginTop: Spacing.xs }}>
                    {buchungHits.map((v) => (
                      <BuchungZeile key={v.buchung.id} v={v} today={today} mitDatum onOeffnen={remember} />
                    ))}
                  </View>
                </>
              )}
              {chatHits.length > 0 && (
                <>
                  {trenner('chats')}
                  <Type variant="eyebrow" tone="text3">Chats</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {chatHits.map((c) => (
                      <PressableScale
                        key={c.id}
                        accessibilityLabel={`Chat ${c.title} öffnen`}
                        onPress={() => {
                          remember();
                          router.push(`/chat/${c.id}`);
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                      >
                        <Sparkles size={18} color={colors.text3} strokeWidth={2} />
                        <View style={{ flex: 1, gap: 1 }}>
                          <Type variant="body" numberOfLines={1}>
                            <Highlighted text={c.title} query={q} />
                          </Type>
                          <Type variant="caption" tone="text3" tabular>
                            {formatDueDate(toDateStr(new Date(c.updatedAt)), today)}
                          </Type>
                        </View>
                      </PressableScale>
                    ))}
                  </View>
                </>
              )}
              {journalHits.length > 0 && (
                <>
                  {trenner('abend')}
                  <Type variant="eyebrow" tone="text3">Abendbetrachtung</Type>
                  <View style={{ marginTop: Spacing.xs }}>
                    {journalHits.map((e) => {
                      // Journal-Einträge haben keine Titel-Zeile — schlicht die
                      // Zeile mit dem Treffer zeigen (gekürzt).
                      const raw = e.text.split('\n').find((l) => l.toLowerCase().includes(q))?.trim() ?? e.text.trim();
                      const line = raw.length > 120 ? `${raw.slice(0, 119)}…` : raw;
                      return (
                        <PressableScale
                          key={e.id}
                          accessibilityLabel={`Betrachtung vom ${e.date} öffnen`}
                          onPress={() => {
                            remember();
                            router.push(`/journal?tag=${e.date}`);
                          }}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm + 2 }}
                        >
                          <MoonStar size={18} color={colors.text3} strokeWidth={2} />
                          <View style={{ flex: 1, gap: 1 }}>
                            <Type variant="body" numberOfLines={1}>{formatDueDate(e.date, today)}</Type>
                            <Type variant="caption" tone="text3" numberOfLines={1}>
                              <Highlighted text={line} query={q} />
                            </Type>
                          </View>
                        </PressableScale>
                      );
                    })}
                  </View>
                </>
              )}
              <Nachschub mehr={mehr} />
            </>
          )}
        </GlassPanel>
      </Reveal>

      {editorTask && <TaskEditorSheet task={editorTask} onClose={() => setEditorTask(null)} />}
      {rescheduleTask && <RescheduleSheet task={rescheduleTask} onClose={() => setRescheduleTask(null)} />}
      {quickTask && (
        <TaskQuickSheet
          task={quickTask}
          onClose={() => setQuickTask(null)}
          onReschedule={() => setRescheduleTask(quickTask)}
        />
      )}
    </>
  );
});
