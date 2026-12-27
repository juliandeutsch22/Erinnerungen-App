// webMitteilungen.ts — Mitteilungen der Web-App, solange sie offen ist.
//
// Ein Browser kennt keine vorausgeplanten Mitteilungen. Bei geschlossener App
// ginge es nur über einen Push-Server — den hat Stoa nicht, und er müsste
// wissen, was ansteht. Offen (Tab im Hintergrund, installiertes Fenster) kann
// die App dagegen selbst auf die Uhr sehen, und genau das tut sie hier.
import type { Task } from '@/data/types';
import { todayStr } from '@/lib/dates';
import { countUntimedDue, selectNotificationWindow } from '@/lib/scheduling';

export type Mitteilung = { tag: string; title: string; body?: string; url: string; taskId?: string };
export type Schlummer = { taskId: string; at: number };

export type Mitteilungswahl = {
  summaryEnabled: boolean;
  summaryTime: string;
  journalReminderEnabled: boolean;
  journalReminderTime: string;
};

/** Was zwischen `von` (exklusiv) und `bis` (einschließlich) fällig wurde. */
export function faelligeMitteilungen(tasks: Task[], schlummer: Schlummer[], wahl: Mitteilungswahl, von: Date, bis: Date): Mitteilung[] {
  const aktive = tasks.filter((t) => !t.deletedAt);
  const faellt = (ms: number) => ms > von.getTime() && ms <= bis.getTime();
  const uhr = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date(bis);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
  const ausAufgabe = (t: Task, wann: number): Mitteilung => ({
    tag: `aufgabe-${t.id}-${wann}`,
    title: t.title,
    body: t.note ?? undefined,
    url: `/aufgabe/${t.id}`,
    taskId: t.id,
  });

  const out = selectNotificationWindow(aktive, von, Infinity)
    .filter((x) => faellt(x.fire.getTime()))
    .map((x) => ausAufgabe(x.task, x.fire.getTime()));
  for (const s of schlummer) {
    const t = aktive.find((x) => x.id === s.taskId && x.completedAt === null);
    if (t && faellt(s.at)) out.push(ausAufgabe(t, s.at));
  }
  const heute = todayStr(bis);
  if (wahl.summaryEnabled && faellt(uhr(wahl.summaryTime))) {
    const n = countUntimedDue(aktive, heute);
    if (n > 0) out.push({ tag: `heute-${heute}`, title: 'Erinnerungen', body: n === 1 ? '1 Ding für heute.' : `${n} Dinge für heute.`, url: '/heute' });
  }
  if (wahl.journalReminderEnabled && faellt(uhr(wahl.journalReminderTime))) {
    out.push({ tag: `abend-${heute}`, title: 'Abendbetrachtung', body: 'Was lief heute gut? Was hast du gelernt?', url: '/heute' });
  }
  return out;
}

export type MitteilungsStand = 'erlaubt' | 'offen' | 'gesperrt' | 'fehlt';

export function mitteilungsStand(): MitteilungsStand {
  if (typeof Notification === 'undefined') return 'fehlt';
  return Notification.permission === 'granted' ? 'erlaubt' : Notification.permission === 'denied' ? 'gesperrt' : 'offen';
}

/** Nur aus einem Tipp heraus — ungefragte Anfragen lehnen Browser still ab. */
export async function mitteilungenErlauben(): Promise<MitteilungsStand> {
  if (mitteilungsStand() === 'offen') await Notification.requestPermission();
  return mitteilungsStand();
}

const STAND_KEY = 'stoa.mitteilungen.bis';
const SCHLUMMER_KEY = 'stoa.mitteilungen.schlummer';
const TAKT_MS = 15_000;
/** So weit greift ein START zurück: ein Neuladen im falschen Moment darf nichts
 *  verschlucken, aber morgens soll nicht die ganze Nacht nachklingeln. */
const RUECKGRIFF_MS = 2 * 60_000;

function leseSchlummer(): Schlummer[] {
  try {
    return JSON.parse(localStorage.getItem(SCHLUMMER_KEY) ?? '[]') as Schlummer[];
  } catch {
    return [];
  }
}

export function schlummern(taskId: string, at: number): void {
  const rest = leseSchlummer().filter((s) => s.taskId !== taskId && s.at > Date.now());
  localStorage.setItem(SCHLUMMER_KEY, JSON.stringify([...rest, { taskId, at }]));
}

async function zeigen(m: Mitteilung): Promise<void> {
  const optionen = { body: m.body, tag: m.tag, icon: '/icons/icon-192.png', lang: 'de', data: { url: m.url, taskId: m.taskId } };
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg?.active) {
    // „Erledigt" und „+1 Std" auf der Mitteilung kann nur der Service Worker.
    const actions = m.taskId ? [{ action: 'done', title: 'Erledigt' }, { action: 'snooze', title: '+1 Std' }] : [];
    await reg.showNotification(m.title, { ...optionen, actions } as NotificationOptions);
    return;
  }
  const n = new Notification(m.title, optionen);
  n.onclick = () => {
    window.focus();
    n.close();
  };
}

/** Sieht regelmäßig auf die Uhr. `lesen` liefert den aktuellen Stand. */
export function mitteilungenStarten(lesen: () => Promise<{ tasks: Task[]; wahl: Mitteilungswahl }>): () => void {
  let frueheste = Date.now() - RUECKGRIFF_MS;
  const runde = async () => {
    const bis = Date.now();
    if (mitteilungsStand() !== 'erlaubt') {
      // Erst ab der Erlaubnis zählen, sonst klingelte der halbe Tag auf einmal.
      frueheste = bis;
      return;
    }
    // Sind mehrere Tabs offen, rückt genau einer die Marke vor und meldet.
    const von = Math.max(frueheste, Number(localStorage.getItem(STAND_KEY)) || 0);
    if (von >= bis) return;
    const { tasks, wahl } = await lesen();
    localStorage.setItem(STAND_KEY, String(bis));
    frueheste = bis;
    for (const m of faelligeMitteilungen(tasks, leseSchlummer(), wahl, new Date(von), new Date(bis))) await zeigen(m);
  };
  const sicher = () =>
    void (navigator.locks ? navigator.locks.request('stoa-mitteilungen', runde) : runde()).catch(() => {});
  sicher();
  const timer = setInterval(sicher, TAKT_MS);
  return () => clearInterval(timer);
}

/** Muss laufen, BEVOR der Router die Adresse liest: bliebe sie stehen, hakte
 *  jedes Neuladen eine wiederkehrende Aufgabe noch einmal ab. */
export function mitteilungAusAdresse(): void {
  const suche = new URLSearchParams(window.location.search);
  const action = suche.get('mitteilung');
  if (!action) return;
  ausAdresse = { action, taskId: suche.get('task') ?? undefined };
  window.history.replaceState(null, '', window.location.pathname);
}
let ausAdresse: MitteilungsAntwort | null = null;

export type MitteilungsAntwort = { action: string; taskId?: string; url?: string };

/** Antworten vom Service Worker: in ein offenes Fenster als Nachricht, in ein
 *  frisch geöffnetes über die Adresse (`/heute?mitteilung=done&task=…`). */
export function mitteilungsAntworten(tun: (a: MitteilungsAntwort) => void): () => void {
  if (ausAdresse) tun(ausAdresse);
  ausAdresse = null;
  const horchen = (e: MessageEvent) => {
    if ((e.data as { stoa?: string } | null)?.stoa === 'mitteilung') tun(e.data as MitteilungsAntwort);
  };
  navigator.serviceWorker?.addEventListener('message', horchen);
  return () => navigator.serviceWorker?.removeEventListener('message', horchen);
}
