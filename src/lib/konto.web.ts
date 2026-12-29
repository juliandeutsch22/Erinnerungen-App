// konto.web.ts — Anmeldung der Web-App und was daran hängt.
//
// Registrieren gibt es nicht. Konten legt der Betreiber in der Firebase-Konsole
// an; die Registrierung ist abgeschaltet (scripts/firebase-einstellen.mjs).
import { EmailAuthProvider, onAuthStateChanged, reauthenticateWithCredential, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword } from 'firebase/auth';
import { create } from 'zustand';

import { rundeAllein, kopieVollstaendig, useAbgleich } from '@/data/web/abgleich';
import { altbestandUebernehmen } from '@/data/web/altbestand';
import { googleStarten, googleTakt } from '@/data/web/google.web';
import { googleLaden } from '@/data/web/googleAbos';
import { anmeldungBeobachten, googleKonto, googleKontoAbgleich } from '@/data/web/googleKonto.web';
import { useGoogleKonto } from '@/data/web/googleKontoTyp';
import { icloud } from '@/data/web/icloud.web';
import { icloudAbgleich } from '@/data/web/icloudAbgleich';
import { useIcloud } from '@/data/web/icloudTyp';
import { beiVermerk, kontoVergessen, setzeKonto } from '@/data/web/idb';
import { auth, beiNeuemStand, server, sitzungDa } from '@/data/web/server.web';
import { ServerFehler } from '@/data/web/serverTyp';
import { einstellungenVerbinden } from '@/lib/einstellungenKonto';
import { beiNeuemPlan, planSenden } from '@/lib/pushPlan';
import { pushAbmelden, pushEinrichten } from '@/lib/push';
import { melde } from '@/lib/undo';

export type Konto = { id: string; email: string };
type Phase =
  | 'start'
  | 'fehlt' // gebaut ohne Firebase-Projekt
  | 'anmelden'
  | 'laden' // erstes Mal auf diesem Gerät: der Bestand kommt
  | 'offen';
export const useKonto = create<{ phase: Phase; konto: Konto | null; ladeFehler: 'netz' | 'speicher' | null }>(() => ({
  phase: 'start',
  konto: null,
  ladeFehler: null,
}));

const KONTO_KEY = 'stoa.konto';

function gemerktesKonto(): Konto | null {
  try {
    return sitzungDa() ? (JSON.parse(localStorage.getItem(KONTO_KEY) ?? 'null') as Konto | null) : null;
  } catch {
    return null;
  }
}

/** Alles, was dieser Browser sonst noch von jemandem weiß. */
function spurenLoeschen(): void {
  for (const k of Object.keys(localStorage)) if (/^(stille|stoa)\./.test(k)) localStorage.removeItem(k);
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
      // Eigener Weg, eigene Fehler: Apple und Google dürfen den Abgleich nicht aufhalten.
      void icloud.takt();
      void googleKonto.takt();
      void googleTakt();
      fehlversuche = 0;
    } catch (e) {
      if (e instanceof ServerFehler && e.art === 'anmeldung') void auth?.currentUser?.getIdToken(true).catch(() => {});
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
  beiNeuemPlan(() => gleichAb(RUHE_MS));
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
  beiNeuemStand(id, () => gleichAb(150));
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
    await icloudAbgleich.laden();
    await googleKontoAbgleich.laden();
    await googleLaden();
  } catch (e) {
    // Alles, was nicht vom Server kommt, ist die Ablage dieses Browsers: voll
    // oder (in manchen privaten Fenstern) gar nicht da.
    oeffnet = null;
    useKonto.setState({ phase: 'laden', konto, ladeFehler: e instanceof ServerFehler ? 'netz' : 'speicher' });
    return;
  }
  useKonto.setState({ phase: 'offen', konto });
  if (n > 0) melde(n === 1 ? 'Ein Eintrag aus diesem Browser liegt jetzt in deinem Konto.' : `${n} Einträge aus diesem Browser liegen jetzt in deinem Konto.`);
  abgleichStarten(konto.id);
  gleichAb();
  icloud.starten();
  googleKonto.starten();
  anmeldungBeobachten();
  googleStarten();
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
  if (!auth) {
    useKonto.setState({ phase: 'fehlt' });
    return;
  }
  // Auch ohne Netz: der Client behält die Sitzung und meldet sie. `null` heißt,
  // dass es wirklich keine gibt — abgemeldet (hier oder in einem anderen Tab),
  // gesperrt, gelöscht oder das Passwort anderswo geändert.
  onAuthStateChanged(auth, (nutzer) => {
    if (nutzer) void oeffnen({ id: nutzer.uid, email: nutzer.email ?? '' });
    else if (oeffnet) window.location.replace('/');
    else useKonto.setState({ phase: 'anmelden' });
  });

  // Schon einmal hier gewesen: nicht auf das Netz warten.
  const gemerkt = gemerktesKonto();
  if (gemerkt) void oeffnen(gemerkt);
}

// ─── Was die Masken rufen ───────────────────────────────────────────────────

function lesbar(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|missing-email/.test(code)) return 'E-Mail oder Passwort stimmt nicht.';
  if (code === 'auth/user-disabled') return 'Dieses Konto ist gesperrt.';
  if (/weak-password|password-does-not-meet/.test(code)) return 'Das Passwort ist zu schwach — nimm ein längeres.';
  if (code === 'auth/too-many-requests') return 'Zu viele Versuche. Warte ein paar Minuten.';
  return 'Der Server ist gerade nicht erreichbar.';
}

/** null = geschafft, sonst der Satz für die Maske. */
async function versuche(tun: () => Promise<unknown>): Promise<string | null> {
  try {
    await tun();
    return null;
  } catch (e) {
    return lesbar(e);
  }
}

export const anmelden = async (email: string, passwort: string): Promise<string | null> =>
  auth && versuche(() => signInWithEmailAndPassword(auth!, email.trim(), passwort));

/** Das neue Passwort setzt man auf der Seite hinter dem Link (von Firebase). */
export const linkAnfordern = async (email: string): Promise<string | null> => {
  const fehler = auth && (await versuche(() => sendPasswordResetEmail(auth!, email.trim(), { url: `${window.location.origin}/` })));
  // Ob es das Konto gibt, erfährt hier niemand.
  return fehler === 'E-Mail oder Passwort stimmt nicht.' ? null : fehler;
};

/** Ändern verlangt das bisherige Passwort — ein offener Browser genügt nicht. */
export async function passwortAendern(alt: string, neu: string): Promise<string | null> {
  const ich = auth?.currentUser;
  if (!ich?.email) return 'Der Server ist gerade nicht erreichbar.';
  const falsch = await versuche(() => reauthenticateWithCredential(ich, EmailAuthProvider.credential(ich.email!, alt)));
  if (falsch) return falsch === 'E-Mail oder Passwort stimmt nicht.' ? 'Das bisherige Passwort stimmt nicht.' : falsch;
  return versuche(() => updatePassword(ich, neu));
}

/** Bringt Offenes noch hinüber. Bleibt etwas liegen, nennt es die Zahl und
 *  meldet NICHT ab — außer `trotzdem`. */
export async function abmelden(trotzdem = false): Promise<number> {
  await einmal();
  if (useIcloud.getState().offen > 0) await icloud.takt(true);
  if (useGoogleKonto.getState().offen > 0) await googleKonto.takt(true);
  const offen = useAbgleich.getState().offen + useIcloud.getState().offen + useGoogleKonto.getState().offen;
  if (offen > 0 && !trotzdem) return offen;
  aktiv = false;
  if (uhr) clearTimeout(uhr);
  await pushAbmelden().catch(() => {});
  await kontoVergessen().catch(() => {});
  spurenLoeschen();
  if (auth) await signOut(auth).catch(() => {});
  window.location.replace('/');
  return 0;
}
