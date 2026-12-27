// konto.web.ts — Anmeldung der Web-App und was daran hängt.
//
// Registrieren gibt es nicht. Konten legt der Betreiber im Supabase-Dashboard
// an; dort ist die Registrierung abgeschaltet (scripts/anmeldung-einstellen.mjs).
import { create } from 'zustand';

import { rundeAllein, kopieVollstaendig, useAbgleich } from '@/data/web/abgleich';
import { altbestandUebernehmen } from '@/data/web/altbestand';
import { beiVermerk, kontoVergessen, setzeKonto } from '@/data/web/idb';
import { server, supabase } from '@/data/web/server';
import { ServerFehler, SITZUNG_KEY } from '@/data/web/serverTyp';
import { einstellungenVerbinden } from '@/lib/einstellungenKonto';
import { planSenden } from '@/lib/pushPlan';
import { pushAbmelden, pushEinrichten } from '@/lib/push';
import { melde } from '@/lib/undo';

export type Konto = { id: string; email: string };
type Phase =
  | 'start'
  | 'fehlt' // gebaut ohne Supabase-Adresse
  | 'anmelden'
  | 'passwort' // über eine Einladung oder „Passwort vergessen" gekommen
  | 'laden' // erstes Mal auf diesem Gerät: der Bestand kommt
  | 'offen';
export const useKonto = create<{ phase: Phase; konto: Konto | null; hinweis: string | null; ladeFehler: 'netz' | 'speicher' | null }>(() => ({
  phase: 'start',
  konto: null,
  hinweis: null,
  ladeFehler: null,
}));

const KONTO_KEY = 'stoa.konto';

// Links aus den Mails tragen ihre Angaben hinter dem #. Der Client räumt sie
// gleich weg, deshalb hier zuerst lesen.
const ausLink = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.hash.slice(1));
const linkArt = ausLink.get('type');
const linkFehler = ausLink.get('error_description');
let passwortNoetig = linkArt === 'recovery' || linkArt === 'invite';

function gemerktesKonto(): Konto | null {
  try {
    return localStorage.getItem(SITZUNG_KEY) ? (JSON.parse(localStorage.getItem(KONTO_KEY) ?? 'null') as Konto | null) : null;
  } catch {
    return null;
  }
}

/** Alles, was dieser Browser sonst noch von jemandem weiß. */
function spurenLoeschen(): void {
  for (const k of Object.keys(localStorage)) if (/^(stille|stoa)\./.test(k) && k !== SITZUNG_KEY) localStorage.removeItem(k);
}

// ─── Abgleich im Takt ───────────────────────────────────────────────────────

let uhr: ReturnType<typeof setTimeout> | null = null;
let faelligAm = 0;
let fehlversuche = 0;
let aktiv = false;

function gleichAb(inMs = 0): void {
  if (!aktiv) return;
  const wann = Date.now() + inMs;
  if (uhr && faelligAm <= wann) return;
  if (uhr) clearTimeout(uhr);
  faelligAm = wann;
  uhr = setTimeout(() => {
    uhr = null;
    void einmal();
  }, inMs);
}

let laeuft: Promise<void> | null = null;
let nochmal = false;
/** Nie zwei zugleich; was währenddessen dazukommt, löst danach eine weitere aus. */
function einmal(): Promise<void> {
  if (laeuft) {
    nochmal = true;
    return laeuft;
  }
  laeuft = (async () => {
    try {
      if (!server) return;
      await rundeAllein(server);
      await planSenden();
      fehlversuche = 0;
    } catch (e) {
      if (e instanceof ServerFehler && e.art === 'anmeldung') void supabase?.auth.refreshSession();
      fehlversuche += 1;
      gleichAb(Math.min(5000 * 2 ** (fehlversuche - 1), 120_000));
    } finally {
      laeuft = null;
      if (nochmal) {
        nochmal = false;
        gleichAb(200);
      }
    }
  })();
  return laeuft;
}

/** Für den Knopf in den Einstellungen. */
export const jetztAbgleichen = (): Promise<void> => einmal();

const RUHE_MS = 700;
const TAKT_MS = 5 * 60_000;

function abgleichStarten(id: string): void {
  if (aktiv) return;
  aktiv = true;
  beiVermerk(() => gleichAb(RUHE_MS));
  const wach = () => {
    if (document.visibilityState === 'visible') gleichAb();
  };
  document.addEventListener('visibilitychange', wach);
  window.addEventListener('focus', wach);
  window.addEventListener('online', () => {
    fehlversuche = 0;
    gleichAb();
  });
  // Ein anderes Gerät hat etwas geschickt: gleich holen. Fällt die Leitung aus,
  // fängt der Takt es auf.
  supabase
    ?.channel('staende')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'staende', filter: `user_id=eq.${id}` }, () => gleichAb(150))
    .subscribe((stand) => {
      if (stand === 'SUBSCRIBED') gleichAb(150);
    });
  setInterval(wach, TAKT_MS);
}

// ─── Öffnen ─────────────────────────────────────────────────────────────────

let oeffnet: string | null = null;

async function oeffnen(konto: Konto): Promise<void> {
  if (oeffnet === konto.id) return;
  oeffnet = konto.id;
  const vorher = localStorage.getItem(KONTO_KEY);
  if (vorher && (JSON.parse(vorher) as Konto).id !== konto.id) {
    // Jemand anderes als zuletzt: dessen Einstellungen gehören nicht hierher.
    // Neu laden, damit auch im Speicher nichts von ihm übrig ist.
    spurenLoeschen();
    localStorage.setItem(KONTO_KEY, JSON.stringify(konto));
    window.location.reload();
    return;
  }
  localStorage.setItem(KONTO_KEY, JSON.stringify(konto));
  let n = 0;
  try {
    await setzeKonto(konto.id);
    if (!(await kopieVollstaendig())) {
      useKonto.setState({ phase: 'laden', konto, ladeFehler: null });
      if (server) await rundeAllein(server);
    }
    // Auch nach einem Abbruch mittendrin: übernommen ist erst, was weg ist.
    n = await altbestandUebernehmen().catch(() => 0);
    await einstellungenVerbinden();
  } catch (e) {
    // Alles, was nicht vom Server kommt, ist die Ablage dieses Browsers: voll
    // oder (in manchen privaten Fenstern) gar nicht da.
    oeffnet = null;
    useKonto.setState({ phase: 'laden', konto, ladeFehler: e instanceof ServerFehler ? 'netz' : 'speicher' });
    return;
  }
  useKonto.setState({ phase: 'offen', konto, hinweis: null });
  if (n > 0) melde(n === 1 ? 'Ein Eintrag aus diesem Browser liegt jetzt in deinem Konto.' : `${n} Einträge aus diesem Browser liegen jetzt in deinem Konto.`);
  abgleichStarten(konto.id);
  gleichAb();
  void pushEinrichten();
}

export const nochmalLaden = (): void => {
  const { konto } = useKonto.getState();
  if (konto) void oeffnen(konto);
};

let gestartet = false;
export function kontoStarten(): void {
  if (gestartet) return;
  gestartet = true;
  if (!supabase) {
    useKonto.setState({ phase: 'fehlt' });
    return;
  }
  if (linkFehler) useKonto.setState({ hinweis: 'Dieser Link gilt nicht mehr. Fordere einen neuen an.' });

  supabase.auth.onAuthStateChange((ereignis, sitzung) => {
    if (ereignis === 'PASSWORD_RECOVERY') passwortNoetig = true;
    if (ereignis === 'SIGNED_OUT') {
      // Abgemeldet — hier, in einem anderen Tab, oder weil das Konto weg ist.
      if (oeffnet || useKonto.getState().phase !== 'anmelden') window.location.replace('/');
      return;
    }
    if (sitzung) {
      const konto = { id: sitzung.user.id, email: sitzung.user.email ?? '' };
      if (passwortNoetig) useKonto.setState({ phase: 'passwort', konto });
      // Nicht im Rückruf selbst: der Client hält dabei seine eigene Sperre.
      else setTimeout(() => void oeffnen(konto), 0);
      return;
    }
    // Ohne Netz lässt sich ein abgelaufenes Token nicht erneuern — die Sitzung
    // liegt aber noch da, und dann gilt sie (der Server prüft ohnehin selbst).
    if (!gemerktesKonto()) useKonto.setState({ phase: 'anmelden' });
  });

  // Schon einmal hier gewesen: nicht auf das Netz warten.
  const gemerkt = gemerktesKonto();
  if (gemerkt && !passwortNoetig) void oeffnen(gemerkt);
}

// ─── Was die Masken rufen ───────────────────────────────────────────────────

function lesbar(e: { message: string; status?: number; code?: string }): string {
  if (e.code === 'invalid_credentials') return 'E-Mail oder Passwort stimmt nicht.';
  if (e.code === 'user_banned') return 'Dieses Konto ist gesperrt.';
  if (e.code === 'email_not_confirmed') return 'Dieses Konto ist noch nicht bestätigt.';
  if (e.code === 'same_password') return 'Das ist schon dein Passwort.';
  if (e.code === 'weak_password') return 'Das Passwort ist zu schwach — nimm ein längeres.';
  if (e.status === 429) return 'Zu viele Versuche. Warte ein paar Minuten.';
  return 'Der Server ist gerade nicht erreichbar.';
}

/** null = geschafft, sonst der Satz für die Maske. */
export async function anmelden(email: string, passwort: string): Promise<string | null> {
  const { error } = (await supabase?.auth.signInWithPassword({ email: email.trim(), password: passwort })) ?? { error: null };
  return error ? lesbar(error) : null;
}

export async function linkAnfordern(email: string): Promise<string | null> {
  const { error } = (await supabase?.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/` })) ?? { error: null };
  return error ? lesbar(error) : null;
}

export async function passwortSetzen(neu: string): Promise<string | null> {
  const { data, error } = (await supabase?.auth.updateUser({ password: neu })) ?? { data: null, error: null };
  if (error) return lesbar(error);
  if (passwortNoetig && data?.user) {
    passwortNoetig = false;
    void oeffnen({ id: data.user.id, email: data.user.email ?? '' });
  }
  return null;
}

/** Ändern verlangt das bisherige Passwort — ein offener Browser genügt nicht. */
export async function passwortAendern(alt: string, neu: string): Promise<string | null> {
  const email = useKonto.getState().konto?.email;
  if (!email) return 'Der Server ist gerade nicht erreichbar.';
  const falsch = await anmelden(email, alt);
  if (falsch) return falsch === 'E-Mail oder Passwort stimmt nicht.' ? 'Das bisherige Passwort stimmt nicht.' : falsch;
  return passwortSetzen(neu);
}

/** Bringt Offenes noch hinüber. Bleibt etwas liegen, nennt es die Zahl und
 *  meldet NICHT ab — außer `trotzdem`. */
export async function abmelden(trotzdem = false): Promise<number> {
  await einmal();
  const { offen } = useAbgleich.getState();
  if (offen > 0 && !trotzdem) return offen;
  aktiv = false;
  if (uhr) clearTimeout(uhr);
  await pushAbmelden().catch(() => {});
  await kontoVergessen().catch(() => {});
  spurenLoeschen();
  // Löst SIGNED_OUT aus; die Seite lädt dann neu.
  await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
  // Ohne Netz behält der Client die Sitzung; abgemeldet ist trotzdem abgemeldet.
  localStorage.removeItem(SITZUNG_KEY);
  window.location.replace('/');
  return 0;
}
