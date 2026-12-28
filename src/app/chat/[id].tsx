// chat/[id].tsx — Vollbild-Chat mit dem Assistenten. Der Verlauf liegt wie ein
// Briefwechsel direkt auf der Schreibtafel: Nutzer-Nachrichten als randlose
// tonale Teal-Fläche, Antworten als frei gesetzter Text (Markdown-Licht über
// MarkdownText — Listen, Überschriften, fett, tappbare Links). Antworten
// streamen Wort für Wort (SSE); während des Wartens atmen drei stille Punkte.
// Der Termin-Kontext steckt als Snapshot im Chat und wandert in die
// System-Instruction; Notiz/Aufgabe werden live mitgelesen.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowUp, CalendarDays, Check, ChevronLeft, Link2, NotebookPen, Pencil, Sparkles, Square, Trash2 } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop } from '@/components/Backdrop';
import { BottomSheet } from '@/components/BottomSheet';
import { ChatLinkSheet } from '@/components/ChatLinkSheet';
import { GlassButton } from '@/components/GlassButton';
import { keyboardDoneProps, KeyboardDoneBar } from '@/components/KeyboardDone';
import { Appear } from '@/components/Appear';
import { MarkdownText } from '@/components/MarkdownText';
import { MicButton } from '@/components/MicButton';
import { Kaestchen } from '@/components/Kaestchen';
import { PressableScale } from '@/components/PressableScale';
import { SchluesselWeg } from '@/components/SchluesselWeg';
import { rollenKlapptZu } from '@/lib/tastatur';
import { betrifftSchluessel } from '@/lib/schluessel';
import { TextInput } from '@/components/TextInput';
import { Type } from '@/components/Type';
import { Verweise } from '@/components/Verweise';
import * as Clipboard from 'expo-clipboard';

import { useAssistentWissen } from '@/data/assistentWissen';
import { useTermin } from '@/data/calendarQueries';
import { getChatRepository, getNoteRepository } from '@/data/index';
import { useAppendMessage, useChatMessages, useChats, useDeleteChat, useUpdateChat } from '@/data/chatQueries';
import { useCreateNote, useNotes, useUpdateNote } from '@/data/noteQueries';
import { useTasks } from '@/data/queries';
import type { Chat, ChatMessage, Task } from '@/data/types';
import { melde, rememberUndo } from '@/lib/undo';
import { useUebernehmen, zurueckgenommen } from '@/lib/useUebernehmen';
import { askAssistant, type AssistantAction, buildEventContext, buildNoteContext, buildTaskContext, type ChatLink, describeAenderung, describeExtras, describeSchritte, extractActions, generateChatTitle, mitlesen, terminUnter, promptChips, resolveTaskHandle } from '@/lib/assistant';
import { runKeyForChat, starteLauf, useAssistantRuns } from '@/lib/assistantRun';
import { formatDueDate, toDateStr } from '@/lib/dates';
import { NichtGefunden, useFehlt } from '@/components/NichtGefunden';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { webNoOutline, SPALTE } from '@/theme/layout';
import { useColors, useReducedMotion } from '@/theme/ThemeProvider';
import { Dur } from '@/theme/motion.tokens';
import { R, Spacing, T } from '@/theme/theme.tokens';
import { useSettings } from '@/theme/settings.store';
import { useToday } from '@/lib/useToday';
import { zurueck } from '@/lib/zurueck';

const URL_RE = /(https?:\/\/[^\s)\]}"']+)/g;

/** Nutzer-Nachricht: schlichter, rechtsbündiger Text (editorialer Dialog),
 *  URLs bleiben tappbar. */
function UserText({ content, color }: { content: string; color: string }) {
  const parts = content.split(URL_RE);
  return (
    <Type variant="body" style={{ fontSize: T.md + 1, lineHeight: (T.md + 1) * 1.5, textAlign: 'right' }}>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <Text
            key={i}
            style={{ color, textDecorationLine: 'underline' }}
            onPress={() => void Linking.openURL(part)}
          >
            {part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
          </Text>
        ) : (
          part
        ),
      )}
    </Type>
  );
}

/** Ein Punkt des Denk-Indikators — die Phase versetzt die Atmung. */
function ThinkingDot({ progress, phase, color }: { progress: SharedValue<number>; phase: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const v = (progress.value + phase) % 1;
    return { opacity: 0.2 + 0.55 * Math.sin(v * Math.PI) };
  });
  return <Animated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }, style]} />;
}

/** Drei still atmende Punkte statt Spinner — der Assistent denkt nach. */
function ThinkingDots() {
  const colors = useColors();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    progress.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.linear }), -1, false);
  }, [reduced, progress]);

  if (reduced) {
    return (
      <View style={{ flexDirection: 'row', gap: 5, paddingVertical: Spacing.sm, paddingLeft: 2 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.text3, opacity: 0.5 }} />
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 5, paddingVertical: Spacing.sm, paddingLeft: 2 }}>
      {[0, 1, 2].map((i) => (
        <ThinkingDot key={i} progress={progress} phase={i * 0.18} color={colors.text2} />
      ))}
    </View>
  );
}

/** Aktionskarte: Vorschläge des Assistenten — einzeln abwählbar, ein Tipp übernimmt. */
function ActionCard({
  actions,
  applied,
  today,
  tasks,
  hasLinkedNote,
  onApply,
}: {
  actions: AssistantAction;
  applied: boolean;
  today: string;
  /** Aktuelle Aufgaben — nur zum Auflösen der Handles in „aenderungen". */
  tasks: Task[];
  /** Ob der Chat an eine Notiz gehängt ist — sonst wird die Checkliste eine neue Notiz. */
  hasLinkedNote: boolean;
  onApply: (selected: AssistantAction) => void;
}) {
  const colors = useColors();
  const router = useRouter();
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const included = (key: string) => !excluded.has(key);
  const toggle = (key: string) => {
    hapticSelect();
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selected: AssistantAction = {
    aufgaben: actions.aufgaben.filter((_, i) => included(`a${i}`)),
    listen: actions.listen.filter((_, i) => included(`l${i}`)),
    aenderungen: actions.aenderungen.filter((_, i) => included(`x${i}`)),
    termine: actions.termine.filter((_, i) => included(`t${i}`)),
    checkliste: actions.checkliste.filter((_, i) => included(`c${i}`)),
    notizen: actions.notizen.filter((_, i) => included(`n${i}`)),
  };
  const count =
    selected.listen.length +
    selected.aufgaben.length +
    selected.termine.length +
    selected.aenderungen.length +
    selected.checkliste.length +
    selected.notizen.length;

  const row = (key: string, label: string, sub: string | null) => {
    const on = included(key);
    return (
      <PressableScale
        key={key}
        accessibilityLabel={on ? `„${label}" abwählen` : `„${label}" auswählen`}
        disabled={applied}
        onPress={() => toggle(key)}
        pressedScale={0.99}
        style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, paddingVertical: 4 }}
      >
        <View style={{ marginTop: 1 }}><Kaestchen an={on} /></View>
        <View style={{ flex: 1, opacity: on || applied ? 1 : 0.45 }}>
          <Type variant="body" style={{ fontSize: T.sm, lineHeight: T.sm * 1.4 }}>{label}</Type>
          {sub && (
            <Type variant="caption" tone="text3" style={{ marginTop: 1 }}>{sub}</Type>
          )}
        </View>
      </PressableScale>
    );
  };

  return (
    <View
      style={{
        marginTop: Spacing.sm,
        backgroundColor: colors.bg2,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: R.lg,
        padding: Spacing.md,
        gap: 2,
        alignSelf: 'stretch',
      }}
    >
      <Type variant="eyebrow" tone="text3" style={{ marginBottom: Spacing.xs }}>Vorschläge</Type>
      {actions.listen.map((l, i) =>
        row(`l${i}`, l.name, ['Projekt', l.ziel ?? '', l.deadline ? `bis ${formatDueDate(l.deadline, today)}` : ''].filter(Boolean).join(' · ')),
      )}
      {actions.aufgaben.map((a, i) => {
        const wann = a.datum ? `${formatDueDate(a.datum, today)}${a.zeit ? ` · ${a.zeit} Uhr` : ''}` : a.zeit ? `${a.zeit} Uhr` : null;
        // Schritte mit anzeigen — sonst sieht man der Zeile nicht an, dass eine
        // Aufgabe MIT Checkliste entsteht statt vieler einzelner.
        const schritte = describeSchritte(a.schritte);
        return row(`a${i}`, a.titel, [wann, schritte, describeExtras(a)].filter(Boolean).join(' · ') || null);
      })}
      {actions.termine.map((t, i) =>
        row(
          `t${i}`,
          t.titel,
          `Termin · ${terminUnter(t, (d) => formatDueDate(d, today))}`,
        ),
      )}
      {/* Änderungen zuletzt: sie fassen Bestehendes an, das liest man mit
          anderem Blick als „wird neu angelegt". */}
      {actions.aenderungen.map((c, i) => {
        const t = resolveTaskHandle(c.handle, tasks);
        // Unbekanntes Handle → die Zeile zeigt das ehrlich an und wird beim
        // Übernehmen übersprungen, statt still zu verschwinden.
        return row(
          `x${i}`,
          t ? t.title : 'Unbekannte Aufgabe',
          t ? describeAenderung(c, (d) => formatDueDate(d, today)) : 'Nicht mehr gefunden — wird übersprungen',
        );
      })}
      {actions.checkliste.map((c, i) => row(`c${i}`, c, hasLinkedNote ? 'Checkliste der Notiz' : 'Neue Notiz-Checkliste'))}
      {actions.notizen.map((n, i) => row(`n${i}`, n.split('\n')[0], 'Notiz'))}
      {applied ? (
        <View style={{ gap: Spacing.xs, paddingTop: Spacing.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Check size={13} color={colors.teal} strokeWidth={2.6} />
            <Type variant="label" tone="teal">Übernommen</Type>
          </View>
          {actions.termine.length > 0 && (
            <PressableScale
              accessibilityLabel="Im Kalender ansehen"
              onPress={() => router.push('/kalender')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
            >
              <CalendarDays size={13} color={colors.teal} strokeWidth={2} />
              <Type variant="label" tone="teal">Im Kalender ansehen</Type>
            </PressableScale>
          )}
        </View>
      ) : (
        <GlassButton
          accessibilityLabel="Ausgewählte Vorschläge übernehmen"
          size="sm"
          onPress={() => onApply(selected)}
          disabled={count === 0}
          style={{ marginTop: Spacing.sm }}
        >
          <Type variant="label" tone="auf">
            {count === 1 ? '1 Vorschlag übernehmen' : `${count} Vorschläge übernehmen`}
          </Type>
        </GlassButton>
      )}
    </View>
  );
}

/** Umbenennen-Sheet: der Titel gehört dem Nutzer, nicht der ersten Nachricht. */
function RenameSheet({ chat, onClose, onRenamed }: { chat: Chat; onClose: () => void; onRenamed: () => void }) {
  const colors = useColors();
  const updateChat = useUpdateChat();
  const [title, setTitle] = useState(chat.title);
  const save = () => {
    const t = title.trim();
    if (t.length > 0 && t !== chat.title) {
      hapticSuccess();
      onRenamed();
      updateChat.mutate({ id: chat.id, patch: { title: t } });
    }
    onClose();
  };
  return (
    <BottomSheet
      visible
      title="Chat umbenennen"
      onClose={onClose}
      footer={
        <GlassButton accessibilityLabel="Titel sichern" onPress={save} disabled={title.trim().length === 0}>
          <Type variant="label" tone="auf">Sichern</Type>
        </GlassButton>
      }
    >
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Titel des Chats"
        placeholderTextColor={colors.text3}
        autoFocus
        selectTextOnFocus
        returnKeyType="done"
        onSubmitEditing={save}
        accessibilityLabel="Titel des Chats"
        style={[
          { fontSize: T.xl, fontWeight: '500', color: colors.text, paddingVertical: Spacing.sm, marginBottom: Spacing.sm },
          webNoOutline,
        ]}
      />
    </BottomSheet>
  );
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const chats = useChats();
  const fehlt = useFehlt((chats.data ?? []).some((c) => c.id === id), chats);
  if (fehlt) return <NichtGefunden title="Diesen Chat gibt es nicht mehr" body="Vielleicht liegt er im Papierkorb — er steht unten bei den Chats." />;
  return <ChatInhalt key={id} />;
}

function ChatInhalt() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, ask, dictate } = useLocalSearchParams<{ id: string; ask?: string; dictate?: string }>();
  const { data: chats } = useChats();
  const { data: messages } = useChatMessages(id);
  const appendMessage = useAppendMessage();
  const updateChat = useUpdateChat();
  const apiKey = useSettings((s) => s.geminiApiKey);
  const memory = useSettings((s) => s.assistantMemory);

  const chat = (chats ?? []).find((c) => c.id === id);

  // Live-Kontext: Notiz/Aufgabe werden bei JEDEM Senden frisch gelesen —
  // der Assistent arbeitet immer mit dem aktuellen Inhalt.
  const { data: notes } = useNotes();
  const { data: tasks } = useTasks();

  // Überblick und Nachschlagen (abschaltbar in den Einstellungen). Die
  // Abendbetrachtung bleibt bewusst außen vor.
  const assistantContextEnabled = useSettings((s) => s.assistantContextEnabled);
  const ladeWissen = useAssistentWissen();
  const today = useToday();
  const linkedNote = chat?.noteId ? (notes ?? []).find((n) => n.id === chat.noteId) : undefined;
  const linkedTask = chat?.taskId ? (tasks ?? []).find((t) => t.id === chat.taskId) : undefined;
  // Alles, woran der Chat hängt, liest mit — nicht nur das Erste davon.
  const termin = useTermin(chat?.eventId);
  const terminContext = termin.data ? buildEventContext(termin.data) : (chat?.context ?? null);
  const effectiveContext =
    [linkedNote && buildNoteContext(linkedNote), linkedTask && buildTaskContext(linkedTask), terminContext].filter(Boolean).join('\n\n') || null;
  const chatLink: ChatLink = linkedNote ? 'note' : linkedTask ? 'task' : effectiveContext ? 'event' : 'none';

  const [draft, setDraft] = useState('');
  // Diktat: der Feldstand vor dem Sprechen, an den das Transkript angehängt wird.
  const dictBaseRef = useRef('');
  const [dictating, setDictating] = useState(false);
  const [linkSheet, setLinkSheet] = useState(false);
  const [renameSheet, setRenameSheet] = useState(false);
  const runKey = runKeyForChat(String(id ?? ''));
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Zwei Quellen: das Übernehmen scheitert hier, die Anfrage im Lauf — der
  // überlebt das Verlassen des Chats, seine Meldung also auch.
  const [eigenerFehler, setError] = useState<string | null>(null);
  const [angehalten, setAngehalten] = useState(false);
  // Dauerhaft und im Konto: sonst böte die Karte nach dem Neuladen an, alles
  // ein zweites Mal anzulegen.
  const antworten = useSettings((s) => s.antwortStand);
  const merkeAntwort = useSettings((s) => s.merkeAntwort);
  const uebernehmen = useUebernehmen();
  const createNote = useCreateNote();
  const updateNote = useUpdateNote();
  const scrollRef = useRef<ScrollView>(null);
  const listHeight = useRef(0);
  // Wer nach oben gescrollt hat, um nachzulesen, wird vom Mitlaufen nicht
  // wieder nach unten gerissen.
  const amEnde = useRef(true);
  const ansEnde = (animated: boolean) => {
    if (amEnde.current) scrollRef.current?.scrollToEnd({ animated });
  };

  // Nachrichten aus dem GELADENEN Verlauf treten NICHT auf — nur neue, die
  // während der Sitzung dazukommen. Merke die IDs, sobald der Verlauf zum
  // ersten Mal da ist (bei neuem Chat: leere Menge → alles Weitere ist neu).
  const historyIdsRef = useRef<Set<string> | null>(null);
  if (historyIdsRef.current === null && messages !== undefined) {
    historyIdsRef.current = new Set(messages.map((m) => m.id));
  }
  const isNewMessage = (mid: string) => historyIdsRef.current !== null && !historyIdsRef.current.has(mid);

  // Streaming: der wachsende Antwort-Text. Er bleibt sichtbar, bis die
  // persistierte Nachricht im Verlauf angekommen ist — sonst blinkt der Übergang.
  const run = useAssistantRuns((st) => st.runs[runKey]);
  const clearRun = useAssistantRuns((st) => st.clear);
  const pending = run?.status === 'running';
  const error = eigenerFehler ?? run?.error ?? null;
  const streamText = pending && run.stream.length > 0 ? run.stream : null;
  // Sobald der Nutzer selbst umbenennt, hält der Auto-Titel für immer still.
  const userRenamedRef = useRef(false);
  const clearOnMessageId = useRef<string | null>(null);
  useEffect(() => {
    if (clearOnMessageId.current && (messages ?? []).some((m) => m.id === clearOnMessageId.current)) {
      clearOnMessageId.current = null;
    }
  }, [messages]);

  // Die „Löschen?"-Rückfrage verfällt still nach ein paar Sekunden.
  useEffect(() => {
    if (!confirmDelete) return;
    const t = setTimeout(() => setConfirmDelete(false), 3500);
    return () => clearTimeout(t);
  }, [confirmDelete]);

  /** Aktions-Auswahl übernehmen: Aufgaben anlegen, Checkliste an die verknüpfte
   *  Notiz hängen — oder, wenn keine verknüpft ist, als NEUE Notiz-Checkliste
   *  anlegen (nichts geht verloren). */
  const bezug = { taskId: chat?.taskId ?? null, eventId: chat?.eventId ?? null, listId: chat?.listId ?? null, personId: chat?.personId ?? null };
  const applyActions = async (m: ChatMessage, selected: AssistantAction) => {
    hapticSuccess();
    // Anwenden liegt zentral in lib/applyActions — dieselbe Reihenfolge
    // (Projekte → Änderungen → Neues) und dieselben Schutzregeln wie im
    // Braindump, beim Verwalter und im Sprach-Sheet. Der Chat war der letzte
    // Bildschirm mit eigener Fassung; die Verdreifachung war beim letzten Mal
    // die Ursache für drei Fehler auf einmal.
    // Scheitert eine Mutation, MUSS das sichtbar werden — sonst tut der Knopf
    // scheinbar nichts und niemand erfährt, warum.
    let res;
    try {
      // Was hier entsteht, gehört dorthin, wo der Chat hängt.
      res = await uebernehmen(selected, { listId: chat?.listId, personId: chat?.personId, eventId: chat?.eventId, taskId: chat?.taskId });
    } catch (e) {
      setError(`Konnte die Vorschläge nicht anlegen: ${e instanceof Error ? e.message : 'Unbekannter Fehler.'}`);
      return;
    }
    // Die Checkliste bleibt hier: sie braucht die verknüpfte Notiz und gibt es
    // nur im Chat — Braindump und Sprach-Sheet kennen sie gar nicht.
    let checklisteZurueck: (() => Promise<unknown>) | null = null;
    if (selected.checkliste.length > 0) {
      const lines = selected.checkliste.map((c) => `- [ ] ${c}`).join('\n');
      if (linkedNote) {
        const { id: noteId, body } = linkedNote;
        await updateNote.mutateAsync({ id: noteId, patch: { body: `${body}\n${lines}` } });
        // Nur die eigenen Zeilen wieder heraus — inzwischen kann mehr dazugekommen sein.
        checklisteZurueck = async () => {
          const jetzt = (await getNoteRepository().getAll()).find((n) => n.id === noteId);
          if (jetzt) await updateNote.mutateAsync({ id: noteId, patch: { body: jetzt.body.replace(`\n${lines}`, '') } });
        };
      } else {
        // Keine verknüpfte Notiz → eigene Notiz mit der Checkliste (erste Zeile = Titel).
        const neu = await createNote.mutateAsync({ body: `Checkliste\n${lines}`, ...bezug });
        checklisteZurueck = () => updateNote.mutateAsync({ id: neu.id, patch: { deletedAt: new Date().toISOString() } });
      }
    }
    merkeAntwort(m.id, { uebernommen: true });
    if (res.zurueck || checklisteZurueck) {
      rememberUndo('Vorschläge übernommen', async () => {
        await res.zurueck?.();
        await checklisteZurueck?.();
        merkeAntwort(m.id, { uebernommen: false });
        melde(zurueckgenommen(res.termine));
      });
    }
  };

  /** Antwort holen für einen gegebenen Verlauf (send + retry teilen sich das). */
  const requestAnswer = async (history: ChatMessage[]) => {
    if (!id) return;
    setError(null);
    setAngehalten(false);
    amEnde.current = true;
    const lauf = starteLauf(runKey, chat?.title ?? 'Chat');
    try {
      // Überblick und Nachschlagen hängen an EINEM Schalter: Wer „App-Überblick
      // aus" wählt, will nicht, dass der Assistent stattdessen nachschlägt.
      const wissen = assistantContextEnabled ? await ladeWissen() : null;
      const answer = await askAssistant(apiKey, history, [wissen?.kontext, effectiveContext].filter(Boolean).join('\n\n') || null, memory, {
        toolData: wissen?.toolData,
        aenderbar: linkedTask ? [linkedTask] : [],
        mitCheckliste: !!linkedNote,
        uebernommen: (mid) => !!antworten[mid]?.uebernommen,
        denken: 'medium',
        signal: lauf.signal,
        onNeu: lauf.neu,
        onDelta: (delta) => {
          lauf.delta(delta);
          ansEnde(false);
        },
      });
      if (!lauf.gilt()) return;
      await sichere(answer);
      hapticSuccess();

      // Auto-Titel nach dem ERSTEN Austausch — es sei denn, der Nutzer hat schon
      // selbst umbenannt (seine Wahl gewinnt immer). Still im Hintergrund.
      const firstUser = history[history.length - 1];
      if (history.length === 1 && !userRenamedRef.current && firstUser) {
        void generateChatTitle(apiKey, firstUser.content, answer).then((title) => {
          if (title && !userRenamedRef.current) updateChat.mutate({ id, patch: { title } });
        });
      }
    } catch (e) {
      lauf.fail(e);
    }
  };

  /** Die Antwort ablegen und den Lauf wegräumen — in dieser Reihenfolge, sonst
   *  blitzt zwischen beidem ein leerer Verlauf auf. */
  const sichert = useRef(false);
  const sichere = async (content: string) => {
    sichert.current = true;
    try {
      const saved = await appendMessage.mutateAsync({ chatId: id, role: 'assistant', content });
      clearOnMessageId.current = saved.id;
      clearRun(runKey);
    } finally {
      sichert.current = false;
    }
  };

  /** Anhalten: was schon dasteht, bleibt stehen. */
  const halteAn = async () => {
    // Im letzten Moment getippt: die ganze Antwort wird schon abgelegt.
    if (sichert.current) return;
    hapticSelect();
    const bisher = mitlesen(useAssistantRuns.getState().runs[runKey]?.stream ?? '').trim();
    clearRun(runKey);
    if (bisher) await sichere(`${bisher}\n\n*Angehalten.*`);
    else setAngehalten(true);
  };

  // Mitten in der Antwort geschlossen oder neu geladen: die Frage ist
  // gespeichert, der Lauf dahin. Ohne Angebot bliebe sie für immer stehen.
  const letzte = messages?.[messages.length - 1];
  const unbeantwortet = !pending && !angehalten && apiKey.length > 0 && letzte?.role === 'user' && !isNewMessage(letzte.id);

  /** Erneut versuchen: der Verlauf endet bereits mit der Nutzer-Nachricht. */
  const retry = () => {
    if ((messages ?? []).length === 0 || pending) return;
    void requestAnswer(messages ?? []);
  };

  const copyMessage = async (content: string) => {
    await Clipboard.setStringAsync(content);
    hapticSelect();
  };

  const saveAsNote = (m: ChatMessage) => {
    hapticSuccess();
    createNote.mutate(
      { body: extractActions(m.content).clean, ...bezug },
      { onSuccess: (n) => merkeAntwort(m.id, { notizId: n.id }) },
    );
  };

  // Bei neuen Nachrichten ans Ende scrollen.
  useEffect(() => {
    const t = setTimeout(() => ansEnde(true), 80);
    return () => clearTimeout(t);
  }, [messages?.length, pending]);

  // Tastatur klappt auf → der Verlauf schrumpft, die letzten Nachrichten dürfen
  // nicht dahinter verschwinden: beim Öffnen mitscrollen, nach der Animation
  // (didShow) einmal exakt ans Ende korrigieren.
  useEffect(() => {
    const subs = [
      ...(Platform.OS === 'ios'
        ? [Keyboard.addListener('keyboardWillShow', () => scrollRef.current?.scrollToEnd({ animated: true }))]
        : []),
      Keyboard.addListener('keyboardDidShow', () => scrollRef.current?.scrollToEnd({ animated: false })),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);

  // Geöffnet und nichts gefragt: der leere Chat räumt sich selbst weg. Gefragt
  // wird die Ablage, nicht der Bildschirm — der könnte hinterherhinken.
  const benutzt = useRef(false);
  const deleteChat = useDeleteChat();
  useEffect(
    () => () => {
      if (benutzt.current || userRenamedRef.current || !id) return;
      void getChatRepository()
        .getMessages(id)
        .then((m) => {
          if (m.length === 0) deleteChat.mutate(id);
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const sendText = async (raw: string) => {
    const text = raw.trim();
    if (!text || !id || !chat || pending) return;
    benutzt.current = true;
    setDraft('');
    setError(null);
    hapticSelect();
    const userMsg = await appendMessage.mutateAsync({ chatId: id, role: 'user', content: text });
    // Titel = erste Nutzer-Nachricht (gekürzt) — bis der Nutzer selbst umbenennt.
    if ((messages ?? []).length === 0 && chat.title === 'Neuer Chat') {
      updateChat.mutate({ id, patch: { title: text.length > 60 ? `${text.slice(0, 59)}…` : text } });
    }
    await requestAnswer([...(messages ?? []), userMsg]);
  };
  const send = () => sendText(draft);
  const kannSenden = draft.trim().length > 0 && apiKey.length > 0;

  // „Plane meinen Tag" & Co.: mitgegebene Frage einmalig automatisch senden.
  const autoAsked = useRef(false);
  useEffect(() => {
    if (!ask || autoAsked.current || !chat || !messages || messages.length > 0 || pending) return;
    autoAsked.current = true;
    void sendText(ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, chat?.id, messages?.length]);

  /** Zweistufig: erst „Löschen?", dann in den Papierkorb (30 Tage, wie die Liste). */
  const remove = () => {
    hapticSelect();
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    benutzt.current = true;
    if (id) {
      updateChat.mutate({ id, patch: { deletedAt: new Date().toISOString() } });
      rememberUndo('Chat in den Papierkorb gelegt', () => updateChat.mutate({ id, patch: { deletedAt: null } }));
    }
    zurueck(router);
  };

  // Tages-Trenner nur, wenn der Chat über mehrere Tage geht.
  const showDayLabels = useMemo(() => {
    const days = new Set((messages ?? []).map((m) => toDateStr(new Date(m.createdAt))));
    return days.size > 1;
  }, [messages]);

  // Während des Streamens den (noch unvollständigen) Aktions-Block verbergen.
  const streamVisible = streamText !== null ? mitlesen(streamText) : null;

  return (
    <View style={{ flex: 1 }}>
      <Backdrop />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={SPALTE}>
        {/* Kopf */}
        <View
          style={{
            paddingTop: insets.top + Spacing.sm,
            paddingHorizontal: Spacing.md,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <PressableScale accessibilityLabel="Zurück" onPress={() => zurueck(router)} style={{ padding: Spacing.sm }}>
            <ChevronLeft size={24} color={colors.text2} strokeWidth={2} />
          </PressableScale>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <PressableScale
              accessibilityLabel="Chat umbenennen"
              disabled={!chat}
              onPress={() => {
                hapticSelect();
                setRenameSheet(true);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' }}
            >
              <Type variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{chat?.title ?? 'Chat'}</Type>
              <Pencil size={11} color={colors.text3} strokeWidth={2} />
            </PressableScale>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <PressableScale
              accessibilityLabel="Chat zuweisen"
              onPress={() => {
                hapticSelect();
                setLinkSheet(true);
              }}
              style={{ padding: Spacing.sm }}
            >
              <Link2 size={20} color={colors.text3} strokeWidth={2} />
            </PressableScale>
            <PressableScale
              accessibilityLabel={confirmDelete ? 'Löschen bestätigen' : 'Chat löschen'}
              onPress={remove}
              style={{ padding: Spacing.sm }}
            >
              {confirmDelete ? (
                <Type variant="label" tone="danger">Löschen?</Type>
              ) : (
                <Trash2 size={20} color={colors.text3} strokeWidth={2} />
              )}
            </PressableScale>
          </View>
        </View>

        {chat && (
          <Verweise
            bezuege={chat}
            onAendern={(patch) => updateChat.mutate({ id: chat.id, patch: patch.eventId === null ? { ...patch, context: null } : patch })}
          />
        )}

        {/* Verlauf */}
        <ScrollView
          ref={scrollRef}
          scrollEventThrottle={32}
          onScroll={({ nativeEvent: n }) => {
            amEnde.current = n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 80;
          }}
          keyboardShouldPersistTaps="handled"
          {...rollenKlapptZu}
          // Schrumpft die Fläche (Tastatur, wachsende Eingabezeile), ans Ende
          // nachziehen — nichts darf hinter der Tastatur liegen bleiben.
          onLayout={(e) => {
            const h = e.nativeEvent.layout.height;
            if (h < listHeight.current) scrollRef.current?.scrollToEnd({ animated: false });
            listHeight.current = h;
          }}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: Spacing.md, gap: Spacing.md }}
        >
          {(messages ?? []).length === 0 && !pending && (
            <View style={{ alignItems: 'center', paddingTop: Spacing.xxl, gap: Spacing.md }}>
              <Sparkles size={22} color={colors.teal} strokeWidth={2} />
              <Type variant="caption" tone="text3" style={{ textAlign: 'center', paddingHorizontal: Spacing.lg }}>
                {linkedNote
                  ? 'Der Assistent liest die Notiz live mit — bitte ihn z. B. um Zusammenfassung, Struktur oder nächste Schritte.'
                  : linkedTask
                    ? 'Der Assistent kennt die Aufgabe samt Details — frag nach einem Plan, Teilschritten oder Formulierungen.'
                    : effectiveContext
                      ? 'Der Assistent kennt den Termin bereits — frag z. B. nach einer Unterkunft, Restaurants oder einer Packliste.'
                      : assistantContextEnabled
                        ? 'Frag den Assistenten — er kennt deine Termine, Aufgaben und Listen im Überblick.'
                        : 'Frag den Assistenten — ohne Verknüpfung antwortet er allgemein.'}
              </Type>
              {/* Prompt-Chips: ein Tipp genügt statt zu tippen. Nur mit Schlüssel. */}
              {apiKey.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md }}>
                  {promptChips(chatLink).map((chip) => (
                    <PressableScale
                      key={chip}
                      accessibilityLabel={`Vorschlag senden: ${chip}`}
                      onPress={() => void sendText(chip)}
                      style={{
                        backgroundColor: colors.bg2,
                        borderWidth: 1,
                        borderColor: colors.border2,
                        borderRadius: R.md,
                        minHeight: 40,
                        justifyContent: 'center',
                        paddingHorizontal: Spacing.md,
                      }}
                    >
                      <Type variant="label" tone="teal">{chip}</Type>
                    </PressableScale>
                  ))}
                </View>
              )}
            </View>
          )}
          {(messages ?? []).map((m, i, arr) => {
            const day = toDateStr(new Date(m.createdAt));
            const prevDay = i > 0 ? toDateStr(new Date(arr[i - 1].createdAt)) : null;
            const separator = showDayLabels && day !== prevDay ? formatDueDate(day, today) : null;
            const { clean, actions } = m.role === 'assistant' ? extractActions(m.content) : { clean: m.content, actions: null };
            return (
              <View key={m.id}>
                {separator && (
                  <Type variant="eyebrow" tone="text3" style={{ textAlign: 'center', marginBottom: Spacing.md, marginTop: i > 0 ? Spacing.sm : 0 }}>
                    {separator}
                  </Type>
                )}
                {m.role === 'user' ? (
                  // Die eigene Nachricht: getönte Fläche, rechts. Tritt leicht von rechts auf (kommt aus der Eingabezeile).
                  <Appear tx={12} skip={!isNewMessage(m.id)} style={{ alignSelf: 'flex-end', maxWidth: '86%' }}>
                    <PressableScale
                      accessibilityLabel="Nachricht kopieren"
                      onLongPress={() => void copyMessage(clean)}
                      pressedScale={0.99}
                      style={{
                        backgroundColor: colors.auswahl,
                        borderWidth: 1,
                        borderColor: colors.auswahlKontur,
                        borderRadius: R.lg,
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                      }}
                    >
                      <UserText content={clean} color={colors.teal} />
                    </PressableScale>
                  </Appear>
                ) : (
                  // Assistent: frei gesetzter Text direkt auf der Tafel — ein Brief, keine SMS.
                  <View style={{ alignSelf: 'stretch', paddingRight: Spacing.sm }}>
                    <PressableScale
                      accessibilityLabel="Antwort kopieren"
                      onLongPress={() => void copyMessage(clean)}
                      pressedScale={0.995}
                    >
                      <MarkdownText markdown={clean} />
                    </PressableScale>
                    {/* Aktionskarte: strukturierte Vorschläge, einzeln abwählbar.
                        Blendet aus scale 0.96 ein — selten gesehen, darf auftreten. */}
                    {actions && (
                      <Appear from={0.96} ty={4} duration={Dur.card} skip={!isNewMessage(m.id)}>
                        <ActionCard
                          actions={actions}
                          applied={!!antworten[m.id]?.uebernommen}
                          today={today}
                          tasks={tasks ?? []}
                          hasLinkedNote={!!linkedNote}
                          onApply={(selected) => void applyActions(m, selected)}
                        />
                      </Appear>
                    )}
                    {/* Antworten lassen sich mit einem Tipp als Notiz ablegen —
                        inklusive der Verknüpfung des Chats (Aufgabe/Termin). */}
                    {(() => {
                      const notizId = antworten[m.id]?.notizId;
                      const da = (notes ?? []).some((n) => n.id === notizId && !n.deletedAt);
                      return (
                        <PressableScale
                          accessibilityLabel={da ? 'Gespeicherte Notiz öffnen' : 'Antwort als Notiz speichern'}
                          onPress={() => (da ? router.push(`/notiz/${notizId}`) : saveAsNote(m))}
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, alignSelf: 'flex-start' }}
                        >
                          <NotebookPen size={12} color={colors.teal} strokeWidth={2} />
                          <Type variant="caption" tone="teal">{da ? 'Als Notiz gespeichert · öffnen' : 'Als Notiz speichern'}</Type>
                        </PressableScale>
                      );
                    })()}
                  </View>
                )}
              </View>
            );
          })}
          {/* Streaming: die Antwort wächst Wort für Wort auf der Tafel — der
              erste Text tritt sanft auf, wo eben noch die Denk-Punkte waren. */}
          {streamVisible !== null && streamVisible.length > 0 && (
            <Appear ty={6} style={{ alignSelf: 'stretch', paddingRight: Spacing.sm }}>
              <MarkdownText markdown={streamVisible} />
            </Appear>
          )}
          {pending && (streamVisible === null || streamVisible.length === 0) && <ThinkingDots />}
          {(error || angehalten || unbeantwortet) && (
            <View style={{ gap: Spacing.xs, paddingHorizontal: Spacing.sm }}>
              <Type variant="caption" tone={error ? 'danger' : 'text3'}>
                {error ?? (angehalten ? 'Angehalten.' : 'Diese Frage blieb ohne Antwort — Stoa wurde vorher geschlossen.')}
              </Type>
              <PressableScale accessibilityLabel="Erneut versuchen" onPress={retry} style={{ alignSelf: 'flex-start' }}>
                <Type variant="label" tone="teal">Erneut versuchen</Type>
              </PressableScale>
              {/* „Prüfe ihn in den Einstellungen" ohne Weg dorthin wäre eine
                  Aufgabe, keine Hilfe — erneut versuchen allein bringt hier
                  nichts, solange der Schlüssel derselbe ist. */}
              {betrifftSchluessel(error) && <SchluesselWeg />}
            </View>
          )}
        </ScrollView>

        {/* Eingabe — bleibt während des Wartens tippbar. */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: Spacing.sm,
            paddingHorizontal: Spacing.md,
            paddingBottom: insets.bottom + Spacing.sm,
            paddingTop: Spacing.xs,
          }}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: colors.bg2,
              borderRadius: R.md,
              borderWidth: 1,
              borderColor: colors.border2,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.sm,
            }}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={
                dictating ? 'Ich höre zu …' : apiKey ? 'Frag den Assistenten…' : 'Erst Schlüssel in den Einstellungen hinterlegen'
              }
              placeholderTextColor={colors.text3}
              editable={apiKey.length > 0}
              multiline
              accessibilityLabel="Nachricht an den Assistenten"
              {...keyboardDoneProps}
              style={[{ fontSize: T.md, color: colors.text, maxHeight: 110, paddingVertical: 2 }, webNoOutline]}
            />
          </View>
          {/* Diktat: füllt das Feld mit gesprochenem Text (On-Device). */}
          {apiKey.length > 0 && (
            <MicButton
              autoStart={dictate === '1'}
              onStart={() => {
                dictBaseRef.current = draft;
              }}
              onText={(transcript) =>
                setDraft((dictBaseRef.current ? `${dictBaseRef.current.trimEnd()} ` : '') + transcript)
              }
              onListeningChange={setDictating}
            />
          )}
          {/* Während der Antwort wird aus Senden Anhalten — an derselben Stelle. */}
          <PressableScale
            accessibilityLabel={pending ? 'Antwort anhalten' : 'Senden'}
            onPress={() => void (pending ? halteAn() : send())}
            disabled={!pending && !kannSenden}
            style={{
              width: 40,
              height: 40,
              borderRadius: R.md,
              backgroundColor: pending || kannSenden ? colors.fill : colors.bg3,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {pending ? (
              <Square size={14} color={colors.auf} fill={colors.auf} strokeWidth={2} />
            ) : (
              <ArrowUp size={20} color={kannSenden ? colors.auf : colors.text3} strokeWidth={2.4} />
            )}
          </PressableScale>
        </View>
      </KeyboardAvoidingView>
      <KeyboardDoneBar />
      {linkSheet && id && <ChatLinkSheet chatId={id} onClose={() => setLinkSheet(false)} />}
      {renameSheet && chat && (
        <RenameSheet chat={chat} onClose={() => setRenameSheet(false)} onRenamed={() => (userRenamedRef.current = true)} />
      )}
    </View>
  );
}
