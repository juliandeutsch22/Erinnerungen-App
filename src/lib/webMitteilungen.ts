// webMitteilungen.ts — was die Web-App wann zu melden hat, und das Zeigen.
//
// Der Plan geht an den Server (pushPlan.ts), der auch bei geschlossener App
// klingelt. Kann der Browser das nicht oder fehlt das Netz, sieht die offene
// App selbst auf die Uhr.
import type { Task } from '@/data/types';
import { todayStr } from '@/lib/dates';
import { countUntimedDue, selectNotificationWindow } from '@/lib/scheduling';
import { isExpired } from '@/lib/taskLogic';
import { type ErinnerungsWahl, type TerminFuerMitteilung, terminMitteilungen } from '@/lib/terminErinnerung';
import { aendere, alle } from '@/data/web/idb';

export type Mitteilung = { tag: string; title: string; body?: string; url: string; taskId?: string };
/** „+1 Std“ — je Aufgabe einer (id = Aufgabe), auf allen Geräten derselbe. */
export type Schlummer = { id: string; at: number };

export type Mitteilungswahl = ErinnerungsWahl & {
  summaryEnabled: boolean;
  summaryTime: string;
  journalReminderEnabled: boolean;
  journalReminderTime: string;
};

export type Geplant = Mitteilung & { at: number };

/** So weit reicht der Plan voraus. Jedes Öffnen der App verlängert ihn. */
export const PLAN_TAGE = 60;

/** Alles, was ab `von` (exklusiv) ansteht — zeitlich geordnet. */
export function planBauen(tasks: Task[], schlummer: Schlummer[], wahl: Mitteilungswahl, von: Date, termine: readonly TerminFuerMitteilung[], tage = PLAN_TAGE): Geplant[] {
  const aktive = tasks.filter((t) => !t.deletedAt);
  const out: Geplant[] = terminMitteilungen(termine, wahl, von);
  const ausAufgabe = (t: Task, at: number) =>
    out.push({ at, tag: `aufgabe-${t.id}-${at}`, title: t.title, body: t.note ?? undefined, url: `/aufgabe/${t.id}`, taskId: t.id });

  for (const { task, fire } of selectNotificationWindow(aktive, von, Infinity)) {
    // Bis es so weit wäre, ist der Anlass vorbei.
    if (!isExpired(task, todayStr(fire))) ausAufgabe(task, fire.getTime());
  }
  for (const s of schlummer) {
    const t = aktive.find((x) => x.id === s.id && x.completedAt === null);
    if (t && s.at > von.getTime()) ausAufgabe(t, s.at);
  }
  for (let i = 0; i <= tage; i += 1) {
    const uhr = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number);
      const d = new Date(von);
      d.setDate(d.getDate() + i);
      d.setHours(h, m, 0, 0);
      return d;
    };
    const sammel = uhr(wahl.summaryTime);
    if (wahl.summaryEnabled && sammel > von) {
      const tag = todayStr(sammel);
      const n = countUntimedDue(aktive, tag);
      if (n > 0) out.push({ at: sammel.getTime(), tag: `heute-${tag}`, title: 'Heute', body: n === 1 ? '1 Ding für heute.' : `${n} Dinge für heute.`, url: '/heute' });
    }
    const abend = uhr(wahl.journalReminderTime);
    if (wahl.journalReminderEnabled && abend > von) {
      out.push({ at: abend.getTime(), tag: `abend-${todayStr(abend)}`, title: 'Abendbetrachtung', body: 'Was lief heute gut? Was hast du gelernt?', url: '/heute' });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Was zwischen `von` (exklusiv) und `bis` (einschließlich) fällig wurde. */
export function faelligeMitteilungen(tasks: Task[], schlummer: Schlummer[], wahl: Mitteilungswahl, von: Date, bis: Date, termine: readonly TerminFuerMitteilung[] = []): Mitteilung[] {
  return planBauen(tasks, schlummer, wahl, von, termine, 1)
    .filter((m) => m.at <= bis.getTime())
    .map(({ at: _at, ...m }) => m);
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
const TAKT_MS = 15_000;
/** So weit greift ein START zurück: ein Neuladen im falschen Moment darf nichts
 *  verschlucken, aber morgens soll nicht die ganze Nacht nachklingeln. */
const RUECKGRIFF_MS = 2 * 60_000;

export function schlummern(taskId: string, at: number): Promise<void> {
  return aendere<Schlummer>('schlummer', (da) => ({
    loeschen: da.filter((s) => s.at <= Date.now()).map((s) => s.id),
    schreiben: [{ id: taskId, at }],
  }));
}

/** Meldet sich der Server bei diesem Browser? Dann schweigt die eigene Uhr,
 *  solange Netz da ist — sonst käme alles doppelt. */
let ueberServer = false;
export const setzeUeberServer = (an: boolean): void => {
  ueberServer = an;
};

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
export function mitteilungenStarten(lesen: (von: Date) => Promise<{ tasks: Task[]; termine: TerminFuerMitteilung[]; wahl: Mitteilungswahl }>): () => void {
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
    if (ueberServer && navigator.onLine) {
      localStorage.setItem(STAND_KEY, String(bis));
      frueheste = bis;
      return;
    }
    const { tasks, termine, wahl } = await lesen(new Date(von));
    localStorage.setItem(STAND_KEY, String(bis));
    frueheste = bis;
    for (const m of faelligeMitteilungen(tasks, await alle<Schlummer>('schlummer'), wahl, new Date(von), new Date(bis), termine)) await zeigen(m);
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
