// notifications.ts — geplante Erinnerungen. Auf dem iPhone lokal, ohne Server.
// Im Web geht der Plan an den Server des Kontos (pushPlan.ts).
//
// Erinnerungs-Engine (Fahrplan §5): iOS erlaubt max. 64 geplante lokale
// Notifications. Strategie: nach jeder Änderung + bei jedem App-Start werden
// die nächsten ~50 fälligen Aufgaben MIT Uhrzeit geplant; Aufgaben ohne
// Uhrzeit bekommen EINE Sammel-Notification („3 Dinge für heute", 9:00).
// Verwaltung pro Aufgabe über die gespeicherte notification_id — nie cancelAll.
import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { getTaskRepository } from '@/data/index';
import { kvStorage } from '@/data/kvStorage';
import { queryKeys } from '@/data/queries';
import type { Task } from '@/data/types';
import { todayStr } from '@/lib/dates';
import { countUntimedDue, NOTIFICATION_WINDOW, selectNotificationWindow } from '@/lib/scheduling';
import { planVormerken } from '@/lib/pushPlan';
import { resolveCompletion } from '@/lib/taskLogic';
import { terminMitteilungen } from '@/lib/terminErinnerung';
import { termineZumErinnern } from '@/lib/terminePlan';
import { mitteilungenStarten, mitteilungsAntworten, mitteilungsStand, PLAN_TAGE, schlummern } from '@/lib/webMitteilungen';
import { useSettings } from '@/theme/settings.store';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const web = Platform.OS === 'web';

export const CATEGORY_TASK = 'task';
export const ACTION_DONE = 'done';
export const ACTION_SNOOZE = 'snooze';

const SUMMARY_ID_KEY = 'stille.notif.summary';
const JOURNAL_ID_KEY = 'stille.notif.journal';
/** Termine haben bei uns keine Zeile, an der ihre Mitteilung hängen könnte. */
const TERMIN_IDS_KEY = 'stille.notif.termine';
/** Schlummernde Mitteilungen: {Aufgabe: {id, at}}. Eine eigene Ablage — an der
 *  `notificationId` der Aufgabe hinge sie im Weg des nächsten Neuplanens, und
 *  „+1 Std" wäre nach der nächsten Änderung still verschwunden. */
const SCHLUMMER_KEY = 'stille.notif.schlummer';
type Schlummer = Record<string, { id: string; at: number }>;

async function schlummerLesen(): Promise<Schlummer> {
  try {
    return JSON.parse((await kvStorage.getItem(SCHLUMMER_KEY)) ?? '{}') as Schlummer;
  } catch {
    return {};
  }
}

async function absagen(id: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    /* bereits weg */
  }
}

// Benachrichtigungen im Vordergrund anzeigen (nur nativ konfigurieren).
if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Kategorien mit Aktionen direkt auf der Mitteilung: „Erledigt" und „+1 Std". */
export async function registerNotificationCategories(): Promise<void> {
  if (!native) return;
  await Notifications.setNotificationCategoryAsync(CATEGORY_TASK, [
    { identifier: ACTION_DONE, buttonTitle: 'Erledigt' },
    { identifier: ACTION_SNOOZE, buttonTitle: '+1 Std' },
  ]);
}

/** Fragt die Notification-Permission an. Gibt zurück, ob gewährt. */
export async function ensureNotificationPermission(): Promise<boolean> {
  // Im Browser fragt nur der Knopf in den Einstellungen — nie der Start.
  if (!native) return web && mitteilungsStand() === 'erlaubt';
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

function summaryBody(count: number): string {
  return count === 1 ? '1 Ding für heute.' : `${count} Dinge für heute.`;
}

// Serialisierung + Debounce: Mutationen feuern in Serie; wir planen einmal,
// kurz nachdem Ruhe eingekehrt ist, und nie zwei Läufe gleichzeitig.
let pending: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> = Promise.resolve();

export function requestReschedule(): void {
  if (web) planVormerken();
  if (!native) return;
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = null;
    running = running.then(() => rescheduleAll().catch(() => {}));
  }, 250);
}

/**
 * Plant das komplette Fenster neu: bestehende pro-Aufgabe-Notifications werden
 * über ihre gespeicherte ID ersetzt (nie cancelAll), dann die nächsten ~50
 * fälligen Aufgaben mit Uhrzeit geplant + die Sammel-Notification.
 */
export async function rescheduleAll(): Promise<void> {
  if (!native) return;
  const granted = await Notifications.getPermissionsAsync().then((p) => p.granted).catch(() => false);
  if (!granted) return;

  const repo = getTaskRepository();
  // Papierkorb-Aufgaben bekommen keine Erinnerungen.
  const tasks = (await repo.getAll()).filter((t) => !t.deletedAt);

  // Kandidaten: offen, mit Datum + Uhrzeit, in der Zukunft — chronologisch, Fenster.
  // Termine teilen sich das Fenster mit ihnen: was zuerst kommt, zählt.
  const jetzt = new Date();
  const termine = terminMitteilungen(await termineZumErinnern(jetzt, PLAN_TAGE), useSettings.getState(), jetzt);
  const aufgaben = selectNotificationWindow(tasks, jetzt);
  const grenze = [...termine.map((t) => t.at), ...aufgaben.map((a) => a.fire.getTime())].sort((a, b) => a - b)[NOTIFICATION_WINDOW - 1] ?? Infinity;
  const windowed = aufgaben.filter((a) => a.fire.getTime() <= grenze);
  const windowIds = new Set(windowed.map((x) => x.task.id));

  // 1. Alte pro-Aufgabe-Notifications außerhalb des Fensters aufräumen.
  for (const t of tasks) {
    if (t.notificationId && !windowIds.has(t.id)) {
      try {
        await Notifications.cancelScheduledNotificationAsync(t.notificationId);
      } catch {
        /* bereits weg */
      }
      await repo.update(t.id, { notificationId: null });
    }
  }

  // 2. Fenster planen (ersetzt bestehende über die gespeicherte ID).
  for (const { task: t, fire } of windowed) {
    if (t.notificationId) {
      try {
        await Notifications.cancelScheduledNotificationAsync(t.notificationId);
      } catch {
        /* bereits weg */
      }
    }
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: t.title,
        body: t.note ?? undefined,
        categoryIdentifier: CATEGORY_TASK,
        data: { taskId: t.id, url: `/aufgabe/${t.id}` },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: fire },
    });
    await repo.update(t.id, { notificationId: id });
  }

  // 3. Termine: alle alten absagen, die nächsten planen.
  await rescheduleTermine(termine.filter((t) => t.at <= grenze).slice(0, NOTIFICATION_WINDOW - windowed.length));

  // 4. Schlummerndes absagen, dessen Aufgabe inzwischen erledigt oder weg ist.
  const schlummer = await schlummerLesen();
  const bleibt: Schlummer = {};
  for (const [taskId, s] of Object.entries(schlummer)) {
    if (s.at <= Date.now()) continue;
    if (tasks.some((t) => t.id === taskId && t.completedAt === null)) bleibt[taskId] = s;
    else await absagen(s.id);
  }
  if (Object.keys(bleibt).length !== Object.keys(schlummer).length) await kvStorage.setItem(SCHLUMMER_KEY, JSON.stringify(bleibt));

  // 5. Sammel-Notification für heutige Aufgaben ohne Uhrzeit (Fahrplan §5).
  await rescheduleSummary(tasks);
}

async function rescheduleTermine(termine: ReturnType<typeof terminMitteilungen>): Promise<void> {
  let alte: string[] = [];
  try {
    alte = JSON.parse((await kvStorage.getItem(TERMIN_IDS_KEY)) ?? '[]') as string[];
  } catch {
    /* unlesbar: dann gibt es nichts abzusagen */
  }
  for (const id of alte) await absagen(id);
  const neue: string[] = [];
  for (const t of termine) {
    neue.push(
      await Notifications.scheduleNotificationAsync({
        content: { title: t.title, body: t.body, data: { url: t.url } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(t.at) },
      }),
    );
  }
  await kvStorage.setItem(TERMIN_IDS_KEY, JSON.stringify(neue));
}

async function rescheduleSummary(tasks: Task[]): Promise<void> {
  const oldId = await kvStorage.getItem(SUMMARY_ID_KEY);
  if (oldId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(oldId);
    } catch {
      /* bereits weg */
    }
    await kvStorage.removeItem(SUMMARY_ID_KEY);
  }

  const { summaryEnabled, summaryTime } = useSettings.getState();
  if (!summaryEnabled) return;

  const [h, m] = (summaryTime || '09:00').split(':').map(Number);
  const next = new Date();
  next.setHours(h, m, 0, 0);
  const isTomorrow = next.getTime() <= Date.now();
  if (isTomorrow) next.setDate(next.getDate() + 1);
  const targetDay = todayStr(next);

  // Zählen, was am Zieltag ohne Uhrzeit fällig ist (überfällige zählen mit).
  const count = countUntimedDue(tasks, targetDay);
  if (count === 0) return;

  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Heute',
      body: summaryBody(count),
      data: { url: '/heute' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: next },
  });
  await kvStorage.setItem(SUMMARY_ID_KEY, id);
}

/** Tägliche Erinnerung an die Abendbetrachtung — eine wiederkehrende
 *  DAILY-Notification. Wird bei Einstellungs-Änderung UND bei jedem App-Start
 *  neu geplant: geplante Notifications überleben eine Neuinstallation
 *  (7-Tage-Sideload!) nicht, die Einstellung schon. Beim Start fragt sie
 *  NICHT nach der Berechtigung (requestPermission=false), nur im Settings-Tap. */
export async function rescheduleJournalReminder(enabled: boolean, time: string, requestPermission = true): Promise<void> {
  if (web) planVormerken();
  if (!native) return;
  const oldId = await kvStorage.getItem(JOURNAL_ID_KEY);
  if (oldId) {
    try {
      await Notifications.cancelScheduledNotificationAsync(oldId);
    } catch {
      /* bereits weg */
    }
    await kvStorage.removeItem(JOURNAL_ID_KEY);
  }
  if (!enabled) return;
  const granted = requestPermission
    ? await ensureNotificationPermission()
    : await Notifications.getPermissionsAsync().then((p) => p.granted).catch(() => false);
  if (!granted) return;
  const [h, m] = (time || '21:00').split(':').map(Number);
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Abendbetrachtung',
      body: 'Was lief heute gut? Was hast du gelernt?',
      data: { url: '/heute' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: h, minute: m },
  });
  await kvStorage.setItem(JOURNAL_ID_KEY, id);
}

/** Snooze: Notification-only, +1 Std ab jetzt (Fälligkeit in der DB bleibt). */
async function snoozeTask(taskId: string): Promise<void> {
  const repo = getTaskRepository();
  const task = (await repo.getAll()).find((t) => t.id === taskId);
  if (!task || task.completedAt !== null || task.deletedAt) return;
  if (web) {
    planVormerken();
    await schlummern(taskId, Date.now() + 60 * 60 * 1000);
    return;
  }
  const at = Date.now() + 60 * 60 * 1000;
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: task.title,
      body: task.note ?? undefined,
      categoryIdentifier: CATEGORY_TASK,
      data: { taskId: task.id, url: `/aufgabe/${task.id}` },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  });
  // Hinter ein laufendes Neuplanen gereiht, sonst überschriebe es die Ablage.
  running = running.then(async () => {
    const schlummer = await schlummerLesen();
    if (schlummer[task.id]) await absagen(schlummer[task.id].id);
    await kvStorage.setItem(SCHLUMMER_KEY, JSON.stringify({ ...schlummer, [task.id]: { id, at } }));
  }).catch(() => {});
  await running;
}

/**
 * Verarbeitet Antworten auf Mitteilungen: „Erledigt", „+1 Std" und den Tap
 * (Deep-Link auf die Aufgabe). Im Root-Layout einhängen.
 *
 * Zwei Wege, damit KEINE Aktion verloren geht:
 *  - Live-Listener für Antworten bei laufender/hintergründiger App.
 *  - getLastNotificationResponseAsync() beim Start, falls eine „Erledigt"-/
 *    „+1 Std"-Aktion die App aus dem beendeten Zustand geweckt hat (die Antwort
 *    kann dann VOR dem Listener eintreffen). Ein Set dedupliziert Doppel-
 *    Zustellungen über die Response-Identität.
 * ⚠️ Auf einem echten Gerät verifizieren — Expo Go verhält sich anders (§8.4).
 */
export function useNotificationResponses(): void {
  const router = useRouter();
  const qc = useQueryClient();

  useEffect(() => {
    const ausfuehren = (action: string, data: { taskId?: string; url?: string } | undefined) => {
      void (async () => {
        if (action === ACTION_DONE && data?.taskId) {
          const repo = getTaskRepository();
          const task = (await repo.getAll()).find((t) => t.id === data.taskId);
          // completedAt-Guard schützt zusätzlich vor Doppel-Abhaken.
          if (task && task.completedAt === null && !task.deletedAt) {
            await repo.update(task.id, resolveCompletion(task, todayStr()));
            await qc.invalidateQueries({ queryKey: queryKeys.tasks });
            requestReschedule();
          }
          return;
        }
        if (action === ACTION_SNOOZE && data?.taskId) {
          await snoozeTask(data.taskId);
          return;
        }
        // Default-Aktion: Tap öffnet die Aufgabe.
        if (typeof data?.url === 'string') router.push(data.url as never);
      })().catch(() => {});
    };

    if (web) {
      const antworten = mitteilungsAntworten((a) => ausfuehren(a.action, a));
      const uhr = mitteilungenStarten(async (von) => ({
        tasks: await getTaskRepository().getAll(),
        termine: await termineZumErinnern(von, 1),
        wahl: useSettings.getState(),
      }));
      return () => {
        antworten();
        uhr();
      };
    }
    if (!native) return;

    const handled = new Set<string>();
    const handle = (response: Notifications.NotificationResponse) => {
      // Ein und dieselbe Antwort kann von getLast… UND dem Listener kommen.
      const key = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      if (handled.has(key)) return;
      handled.add(key);
      ausfuehren(response.actionIdentifier, response.notification.request.content.data as { taskId?: string; url?: string } | undefined);
    };

    const sub = Notifications.addNotificationResponseReceivedListener(handle);

    // Kaltstart durch eine Notification-Aktion: die auslösende Antwort nachholen.
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (last) handle(last);
      })
      .catch(() => {});

    return () => sub.remove();
  }, [router, qc]);
}
