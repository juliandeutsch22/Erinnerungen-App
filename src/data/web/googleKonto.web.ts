// googleKonto.web.ts — Google-Kalender zum Lesen und Ändern, nach einer Anmeldung
// bei Google (functions/src/googleKonto.ts). Der Abgleich ist derselbe wie beim
// iPhone-Kalender.
import { melde } from '@/lib/undo';
import { useSettings } from '@/theme/settings.store';

import { davAbgleich, type Rufen } from './davAbgleich';
import { davKalender } from './davKalender.web';
import { useGoogleKonto } from './googleKontoTyp';
import { rufen } from './server.web';

const rufe: Rufen = (daten) => rufen('googleKonto', daten);

export const googleKontoAbgleich = davAbgleich({ tabelle: 'googleKonto', stand: useGoogleKonto, name: 'Google-Kalender', dort: 'bei Google' });
export const googleKonto = davKalender({ abgleich: googleKontoAbgleich, stand: useGoogleKonto, rufe, schloss: 'stoa-google-konto', name: 'Google-Kalender', herkunft: 'Google' });

// ─── Anmelden ───────────────────────────────────────────────────────────────

/** Liegt außerhalb des Bestands: am Computer führt die Anmeldung aus der App
 *  hinaus und lädt sie danach neu. */
const MERKER = 'stoa-google-anmeldung';
const GILT_MS = 20 * 60_000;
type Merker = { seit: number; erstes: boolean };
function unterwegs(): Merker | null {
  try {
    const m = JSON.parse(localStorage.getItem(MERKER) ?? 'null') as Merker | null;
    return m && Date.now() - m.seit < GILT_MS ? m : null;
  } catch {
    return null;
  }
}

/** Als App am Home-Bildschirm lädt nach der Anmeldung nichts neu: sobald man
 *  zurück ist, nachsehen, ob sie geklappt hat. */
export function anmeldungBeobachten(): void {
  const nachsehen = () => {
    if (document.visibilityState === 'visible' && unterwegs()) void googleKonto.takt(true);
  };
  document.addEventListener('visibilitychange', nachsehen);
  window.addEventListener('focus', nachsehen);
}

useGoogleKonto.subscribe(({ benutzer, kalender, problem, zuletzt }) => {
  const m = unterwegs();
  if (!m || !benutzer || kalender.length === 0 || problem) return;
  // Eine erneuerte Anmeldung gilt erst, wenn wirklich wieder abgeglichen wurde.
  if (!m.erstes && zuletzt < m.seit) return;
  localStorage.removeItem(MERKER);
  melde(m.erstes ? 'Dein Google-Kalender ist verbunden.' : 'Google ist wieder verbunden.');
  // Was bei Google ausgeblendet ist, beginnt auch hier so — einmal, auf dem Gerät,
  // das gerade verbunden hat. Danach gelten die Schalter in Stoa.
  const leise = m.erstes ? kalender.filter((k) => k.leise).map((k) => k.id) : [];
  if (leise.length > 0) useSettings.setState((s) => ({ icloudAus: [...new Set([...s.icloudAus, ...leise])] }));
});

/** `bereit`: Client-ID und Schlüssel liegen schon auf dem Server. `rueckweg`: die
 *  Adresse, die man bei Google eintragen muss. */
export const zugangsstand = () => rufe<{ rueckweg: string; bereit: boolean }>({ was: 'stand' });

/** Google gibt die Zugangsdaten als JSON-Datei heraus; wer deren Inhalt einfügt,
 *  meint dasselbe. */
export function ausDatei(text: string): { id: string; geheim: string } | null {
  try {
    const j = JSON.parse(text) as Record<string, { client_id?: string; client_secret?: string }>;
    const w = j.web ?? j.installed;
    return w?.client_id && w.client_secret ? { id: w.client_id, geheim: w.client_secret } : null;
  } catch {
    return null;
  }
}

const SAETZE: Record<string, string> = {
  id: 'Das ist keine Client-ID. Sie endet mit „.apps.googleusercontent.com“.',
  geheim: 'Das ist kein Clientschlüssel. Er beginnt meist mit „GOCSPX-“.',
};

/** Führt zu Google. Ohne Angaben mit denen vom letzten Mal. Liefert nur etwas
 *  zurück, wenn es nicht dazu kommt. */
export async function googleAnmelden(zugang: { id: string; geheim: string } | null): Promise<string | null> {
  const eigenes = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  try {
    const r = await rufe<{ url?: string }>({ was: 'anmelden', eigenes, ...zugang });
    if (!r.url) return SAETZE[r.fehler ?? ''] ?? 'Google antwortet gerade nicht. Versuch es in ein paar Minuten noch einmal.';
    localStorage.setItem(MERKER, JSON.stringify({ seit: Date.now(), erstes: useGoogleKonto.getState().benutzer === null } satisfies Merker));
    window.location.assign(r.url);
    return null;
  } catch {
    return 'Der Server ist gerade nicht erreichbar.';
  }
}
