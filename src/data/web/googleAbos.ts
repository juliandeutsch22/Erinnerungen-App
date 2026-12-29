// googleAbos.ts — hält Kopien der verbundenen Google-Kalender im Browser. Nur zum
// Lesen, deshalb viel schlichter als der iPhone-Kalender: je Kalender ein Text, der
// ersetzt wird, sobald Google einen anderen hat.
import { hole, meldeFremdes, transaktion } from './idb';
import { feedLesen, type Feed } from './googleFeed';
import { type GoogleKalender, useGoogle } from './googleTyp';
import type { Vorkommen } from './ical';

type Art = 'form' | 'adresse' | 'gross' | 'viele' | 'netz';
export type GoogleRufen = <T>(daten: object) => Promise<T & { fehler?: Art }>;
type Liste = { kalender: { id: string; von: string; name: string }[] };
type Kopf = { id: 'google'; kalender: GoogleKalender[] };
type Text = { id: string; ics: string };

const kopf = async (): Promise<GoogleKalender[]> => (await hole<Kopf>('meta', 'google'))?.kalender ?? [];

/** Beim Öffnen der App: was beim letzten Mal galt, steht gleich da. */
export async function googleLaden(): Promise<void> {
  useGoogle.setState({ kalender: await kopf() });
}

/** Ändert Liste und Texte in einem Zug. */
async function buche(tun: (da: GoogleKalender[], texte: IDBObjectStore) => GoogleKalender[]): Promise<void> {
  const kalender = await transaktion<GoogleKalender[]>(['google', 'meta'], 'readwrite', (s, ergebnis, sicher) => {
    const req = s('meta').get('google');
    req.onsuccess = sicher(() => {
      const neu = tun((req.result as Kopf | undefined)?.kalender ?? [], s('google'));
      s('meta').put({ id: 'google', kalender: neu } satisfies Kopf);
      ergebnis(neu);
    });
  });
  useGoogle.setState({ kalender });
}

/** Die Liste vom Server gilt: auch ein anderes Gerät verbindet und entfernt. */
const uebernehmen = (r: Liste) =>
  buche((da, texte) => {
    for (const k of da) if (!r.kalender.some((x) => x.id === k.id)) texte.delete(k.id);
    return r.kalender.map((k) => ({ zuletzt: 0, zahl: 0, marke: null, problem: null, ...da.find((x) => x.id === k.id), ...k }));
  });

// ─── Lesen ──────────────────────────────────────────────────────────────────

let gelesen = new Map<string, { marke: string; feed: Feed }>();

export type GoogleTermin = Vorkommen & { key: string; kalender: string };

export async function googleTermine(from: Date, to: Date, ohne: readonly string[] = []): Promise<GoogleTermin[]> {
  const kalender = await kopf();
  if (kalender.length === 0) return [];
  gelesen = new Map([...gelesen].filter(([id]) => kalender.some((k) => k.id === id)));
  const aus: GoogleTermin[] = [];
  const belegt = new Set<string>();
  for (const k of kalender) {
    if (!k.marke || ohne.includes(k.id)) continue;
    let da = gelesen.get(k.id);
    if (da?.marke !== k.marke) {
      // Der Text kann mehrere MB haben: geholt wird er nur, wenn er neu ist.
      const t = await hole<Text>('google', k.id);
      if (!t) continue;
      gelesen.set(k.id, (da = { marke: k.marke, feed: feedLesen(t.ics, k.von) }));
    }
    for (const v of da.feed.im(from, to)) {
      // Dieselbe Einladung kann auch im iPhone-Kalender stehen: eigene Schlüssel.
      let key = `${k.id}:${v.uid}${v.rid === null ? '' : `:${v.rid}`}`;
      while (belegt.has(key)) key += '+';
      belegt.add(key);
      aus.push({ ...v, key, kalender: k.id });
    }
  }
  return aus;
}

// ─── Holen, verbinden, entfernen ────────────────────────────────────────────

/** Sieht bei jedem Kalender nach. Wirft nie; was scheitert, steht am Kalender. */
export async function googleRunde(rufe: GoogleRufen): Promise<void> {
  useGoogle.setState({ laeuft: true });
  try {
    const vorher = JSON.stringify((await kopf()).map((k) => [k.id, k.name]));
    const r = await rufe<Liste>({ was: 'liste' });
    await uebernehmen(r);
    const anders = JSON.stringify(r.kalender.map((k) => [k.id, k.name])) !== vorher;
    for (const { id, von } of r.kalender) {
      const marke = (await kopf()).find((k) => k.id === id)?.marke ?? null;
      const x = await rufe<{ gleich?: true; marke: string; ics: string }>({ was: 'holen', id, marke }).catch(() => ({ fehler: 'netz' as const }));
      if ('fehler' in x && x.fehler) {
        const problem = x.fehler === 'adresse' || x.fehler === 'gross' ? x.fehler : 'netz';
        await buche((da) => da.map((k) => (k.id === id ? { ...k, problem } : k)));
        continue;
      }
      const neu = 'ics' in x && x.ics ? { marke: x.marke, ics: x.ics } : null;
      const zahl = neu ? feedLesen(neu.ics, von).zahl : null;
      await buche((da, texte) => {
        // Inzwischen entfernt: dann bleibt auch kein Text liegen.
        if (neu && da.some((k) => k.id === id)) texte.put({ id, ics: neu.ics } satisfies Text);
        return da.map((k) => (k.id === id ? { ...k, problem: null, zuletzt: Date.now(), marke: neu?.marke ?? k.marke, zahl: zahl ?? k.zahl } : k));
      });
      if (neu) meldeFremdes();
    }
    if (anders) meldeFremdes();
  } catch {
    // Der eigene Server ist nicht erreichbar. Die Kopien tragen weiter.
    await buche((da) => da.map((k) => ({ ...k, problem: k.problem ?? 'netz' }))).catch(() => {});
  } finally {
    useGoogle.setState({ laeuft: false });
  }
}

const SAETZE: Record<Art, string> = {
  form: 'Das ist keine Kalenderadresse von Google. Sie beginnt mit „https://calendar.google.com/calendar/ical/“ und endet mit „.ics“.',
  adresse: 'Google kennt diese Adresse nicht. Kopiere sie noch einmal vollständig aus dem Feld „Privatadresse im iCal-Format“.',
  gross: 'Dieser Kalender ist zu groß. Stoa fasst bis zu 15 MB.',
  viele: 'Mehr als 20 Google-Kalender gehen nicht. Entferne zuerst einen.',
  netz: 'Google antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.',
};

/** null = verbunden, sonst der Satz für die Maske. */
export async function googleDazu(rufe: GoogleRufen, adresse: string): Promise<string | null> {
  try {
    const r = await rufe<Liste & { neu: string }>({ was: 'dazu', adresse });
    if (r.fehler) return SAETZE[r.fehler];
    await uebernehmen(r);
    // Mit neuer Adresse ist das alte Problem vorbei.
    await buche((da) => da.map((k) => (k.id === r.neu ? { ...k, problem: null } : k)));
    return null;
  } catch {
    return 'Der Server ist gerade nicht erreichbar.';
  }
}

/** Liefert false, wenn der Server nicht zu erreichen war: dann läge die Adresse
 *  noch dort, und „entfernt“ wäre gelogen. */
export async function googleEntfernen(rufe: GoogleRufen, id: string): Promise<boolean> {
  try {
    await uebernehmen(await rufe<Liste>({ was: 'weg', id }));
  } catch {
    return false;
  }
  meldeFremdes();
  return true;
}
