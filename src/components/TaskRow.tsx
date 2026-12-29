// TaskRow.tsx — eine Aufgaben-Zeile: Haken (Teal-Puls) + Titel + Meta-Zeile.
// Swipe rechts = erledigt, Swipe links = „Neu planen" (Fahrplan §3.6).
// Überfällig steht als roter Text da, nie als Fläche.
import { useRouter } from 'expo-router';
import { CalendarClock, Check, Flag, Link2, ListChecks, NotebookPen, PauseCircle, Repeat, UserRound } from 'lucide-react-native';
import React, { memo, useEffect, useState } from 'react';
import { View } from 'react-native';

import { Highlighted } from '@/components/Highlighted';
import { PressableScale } from '@/components/PressableScale';
import { Wischzeile } from '@/components/Wischzeile';
import { TaskCheck } from '@/components/TaskCheck';
import { useStrich } from '@/components/DurchStrich';
import { Zeile } from '@/components/Zeile';
import { Type } from '@/components/Type';
import { useAufgabenBezug } from '@/data/aufgabenBezug';
import type { List, Task } from '@/data/types';
import { formatDueDate } from '@/lib/dates';
import { hapticSelect, hapticSuccess } from '@/lib/haptics';
import { subtaskProgress } from '@/lib/taskFilters';
import { isExpired, isOverdue, isWaiting, waitingLabel } from '@/lib/taskLogic';
import { useColors } from '@/theme/ThemeProvider';
import { R, Spacing } from '@/theme/theme.tokens';

/** So lange steht eine abgehakte Zeile noch da, bevor sie weitergeht (Browser). */
const HAKEN_MS = 300;

type Props = {
  task: Task;
  today: string;
  /** Liste anzeigen (in Smart-Ansichten); in der Listen-Detailansicht weglassen. */
  list?: List;
  /** 'time-only': nur Uhrzeit zeigen (Tagesgruppen — das Datum steht im Header). */
  showDue?: boolean | 'time-only';
  /** Termin-Verknüpfungs-Glyph zeigen; unter dem verknüpften Termin selbst überflüssig. */
  showEventLink?: boolean;
  /** Suchbegriff: Fundstellen in Titel und Notiz werden hervorgehoben. */
  highlight?: string;
  onToggle: (next: boolean) => void;
  onPress: () => void;
  onReschedule?: () => void;
  /** Langes Drücken (Schnellmenü). */
  onLongPress?: () => void;
};

/** Gezeichnet wird nur, was sich geändert hat: wer eine Aufgabe abhakt, soll nicht
 *  auf die 200 anderen warten. Die Rückrufe zählen dabei nicht mit — sie dürfen
 *  deshalb nur an `task` und `highlight` hängen, an nichts sonst. */
function gleich(a: Props, b: Props): boolean {
  return (
    a.task === b.task && a.today === b.today && a.list === b.list && a.showDue === b.showDue &&
    a.showEventLink === b.showEventLink && a.highlight === b.highlight && !a.onReschedule === !b.onReschedule && !a.onLongPress === !b.onLongPress
  );
}

export const TaskRow = memo(function TaskRow({
  task,
  today,
  list,
  showDue = true,
  showEventLink = true,
  highlight,
  onToggle: speichere,
  onPress,
  onReschedule,
  onLongPress,
}: Props) {
  const colors = useColors();
  const router = useRouter();
  const strich = useStrich();
  // Der Haken steht im selben Moment, gespeichert wird gleich danach. Er gilt für
  // genau diesen Stand der Aufgabe: kommt der neue, zählt wieder der. Bleibt er
  // aus (Speichern gescheitert), geht der Haken zurück. Eine Wiederholung ist
  // sofort wieder offen, mit neuem Datum: dort steht der Haken noch kurz da.
  const [eben, setEben] = useState<{ stand: Task; done: boolean; jung: boolean } | null>(null);
  const weiter = !!eben?.jung && eben.done && task.completedAt === null && task.dueDate !== eben.stand.dueDate;
  const frisch = eben !== null && (eben.stand === task || weiter);
  const done = frisch ? eben.done : task.completedAt !== null;
  useEffect(() => {
    if (!eben) return undefined;
    const t = eben.jung
      ? setTimeout(() => setEben({ ...eben, jung: false }), 500)
      : setTimeout(() => setEben(null), 1000);
    return () => clearTimeout(t);
  }, [eben]);
  const onToggle = (next: boolean) => {
    if (frisch) return; // zweiter Tipp auf dieselbe Handlung
    setEben({ stand: task, done: next, jung: true });
    speichere(next);
  };
  // Verknüpfte Notiz? Kleiner Glyph in der Titelzeile (analog zum Termin-Link).
  const { mitNotiz, personen } = useAufgabenBezug();
  const hasNote = mitNotiz.has(task.id);
  const overdue = isOverdue(task, today);
  const progress = subtaskProgress(task.subtasks);
  // Die Person, an der die Aufgabe hängt — und, falls gewartet wird, die
  // ruhige Zeile darunter. Beides ist ausdrücklich OHNE Dauer: „seit zwölf
  // Tagen" wäre ein Schuld-Zähler für etwas, das man nicht in der Hand hat.
  const person = task.personId ? personen.get(task.personId) : undefined;
  const wartet = isWaiting(task);
  const wartetText = waitingLabel(task, person?.name ?? null);

  const metaParts: { text: string; tone: 'danger' | 'teal' | 'text3' }[] = [];
  if (showDue === 'time-only') {
    if (task.dueTime) metaParts.push({ text: task.dueTime, tone: 'text3' });
  } else if (showDue && task.dueDate) {
    metaParts.push({
      text: formatDueDate(task.dueDate, today) + (task.dueTime ? `, ${task.dueTime}` : ''),
      tone: done ? 'text3' : overdue ? 'danger' : task.dueDate === today ? 'teal' : 'text3',
    });
  }
  // Offen und doch nicht dran: ohne den Satz sähe sie vergessen aus.
  if (isExpired(task, today)) metaParts.push({ text: `Galt bis ${formatDueDate(task.expiresOn!, today).replace('Gestern', 'gestern')}`, tone: 'text3' });
  if (list) metaParts.push({ text: list.name, tone: 'text3' });
  // Wartend: „Wartet auf …" steht VORN. Das Datum bleibt stehen, verliert aber
  // von selbst seine Farbe — `isOverdue` gibt für Wartendes false zurück, also
  // wird aus der Mahnung eine schlichte Angabe.
  if (wartet && wartetText) metaParts.unshift({ text: wartetText, tone: 'text3' });
  else if (person) metaParts.push({ text: person.name, tone: 'text3' });

  const row = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
        paddingVertical: Spacing.sm + 2,
      }}
    >
      <TaskCheck
        checked={done}
        onToggle={onToggle}
        accessibilityLabel={done ? `${task.title} — wieder öffnen` : `${task.title} — erledigen`}
      />
      <PressableScale accessibilityLabel={`${task.title} bearbeiten`} onPress={onPress} onLongPress={onLongPress} pressedScale={0.99} style={{ flex: 1 }}>
        <View style={{ gap: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
            <Type
              variant="body"
              style={[{ flexShrink: 1 }, strich(done)]}
              numberOfLines={2}
            >
              <Highlighted text={task.title} query={highlight} />
            </Type>
            {wartet && <PauseCircle size={13} color={colors.text3} strokeWidth={2} />}
            {!wartet && person && <UserRound size={13} color={colors.text3} strokeWidth={2} />}
            {task.flagged && <Flag size={13} color={colors.warning} fill={colors.warning} strokeWidth={2} />}
            {task.rrule && <Repeat size={13} color={colors.text3} strokeWidth={2} />}
            {showEventLink && task.eventId && <Link2 size={13} color={colors.text3} strokeWidth={2} />}
            {hasNote && <NotebookPen size={13} color={colors.text3} strokeWidth={2} />}
          </View>
          {(metaParts.length > 0 || task.note || progress.total > 0) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              {metaParts.map((p, i) => (
                <Type key={i} variant="caption" tone={p.tone}>
                  {p.text}
                </Type>
              ))}
              {progress.total > 0 && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                  <ListChecks size={11} color={progress.done === progress.total ? colors.teal : colors.text3} strokeWidth={2} />
                  <Type variant="caption" tone={progress.done === progress.total ? 'teal' : 'text3'} tabular>
                    {progress.done}/{progress.total}
                  </Type>
                </View>
              )}
              {task.note ? (
                <Type variant="caption" tone="text3" numberOfLines={1} style={{ flexShrink: 1 }}>
                  <Highlighted text={task.note} query={highlight} />
                </Type>
              ) : null}
            </View>
          )}
          {task.tags.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 2 }}>
              {task.tags.map((tag) => (
                // Tippen öffnet die gefilterte Ansicht für genau diesen Tag.
                <PressableScale
                  key={tag}
                  accessibilityLabel={`Alle Aufgaben mit #${tag} anzeigen`}
                  onPress={() => {
                    hapticSelect();
                    router.push(`/tag/${encodeURIComponent(tag)}`);
                  }}
                  style={{ paddingVertical: 1, paddingHorizontal: Spacing.xs + 1, borderRadius: R.pill, backgroundColor: colors.chip, borderWidth: 1, borderColor: colors.chipBorder }}
                >
                  <Type variant="caption" tone="text3">#{tag}</Type>
                </PressableScale>
              ))}
            </View>
          )}
        </View>
      </PressableScale>
    </View>
  );

  // Erledigte Zeilen brauchen keine Swipe-Aktionen.
  return (
    <Zeile haelt={frisch ? HAKEN_MS : 0}>
      <Wischzeile
        nachRechts={done ? undefined : {
          label: 'Erledigt',
          Icon: Check,
          onAktion: () => {
            hapticSuccess();
            onToggle(true);
          },
        }}
        nachLinks={
          done || !onReschedule ? undefined : {
            label: 'Neu planen',
            Icon: CalendarClock,
            onAktion: () => {
              hapticSelect();
              onReschedule();
            },
          }
        }
      >
        {row}
      </Wischzeile>
    </Zeile>
  );
}, gleich);
