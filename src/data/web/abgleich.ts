// abgleich.ts — hält die Arbeitskopie im Browser und den Bestand des Kontos bei
// Supabase gleich.
//
// Eine Runde: holen, was andere Geräte geändert haben — schicken, was hier im
// Ausgangskorb liegt — Dateien nachreichen. Erst holen, dann schicken: nur so
// fällt auf, wenn beide Seiten denselben Text geändert haben.
import { create } from 'zustand';

import { abendeOhneDoppelte } from './abende';
import { ABLAGEN, alle, hole, meldeFremdes, nurHier, transaktion, type Vermerk, type Zeile } from './idb';
import { type Aenderung, type Server, ServerFehler, type ServerZeile } from './serverTyp';
import { beideTexte, gleich, istFliesstext } from './zusammenfuehren';

const SEITE = 500;
const PAKET = 200;
const PAKET_ZEICHEN = 1_000_000;

export type AbgleichStand = {
  laeuft: boolean;
  /** Änderungen, die noch nicht beim Server sind. */
  offen: number;
  abgelehnt: number;
  /** Letzte vollständige Runde (ms), 0 = noch keine. */
  zuletzt: number;
  problem: 'netz' | 'anmeldung' | null;
};
export const useAbgleich = create<AbgleichStand>(() => ({ laeuft: false, offen: 0, abgelehnt: 0, zuletzt: 0, problem: null }));

type Marke = { id: 'stand'; stand: number; vollstaendig: boolean };
const marke = async (): Promise<Marke> => (await hole<Marke>('meta', 'stand')) ?? { id: 'stand', stand: 0, vollstaendig: false };
/** War der ganze Bestand schon einmal hier? Vorher darf nichts angelegt werden. */
export const kopieVollstaendig = async (): Promise<boolean> => (await marke()).vollstaendig;

// ─── Holen ──────────────────────────────────────────────────────────────────

/** Eine Zeile vom Server trifft auf den eigenen Vermerk. Rein und prüfbar. */
export function einarbeiten(z: ServerZeile, v: Vermerk | null): { zeile: Zeile | null | 'lassen'; vermerk: Vermerk | null } {
  if (v?.geloescht) return z.geloescht ? { zeile: null, vermerk: null } : { zeile: 'lassen', vermerk: v };
  if (z.geloescht) {
    // Hier neu angelegt und noch nie geschickt: das ist ein neuer Eintrag, kein
    // Rest des alten. Alles andere ist woanders endgültig gelöscht worden.
    return v?.neu && !v.gesendet ? { zeile: 'lassen', vermerk: v } : { zeile: null, vermerk: null };
  }
  if (!v) return { zeile: { ...z.daten, id: z.id }, vermerk: null };

  let vermerk = v;
  for (const [feld, meins] of Object.entries(v.felder)) {
    const ihres = z.daten[feld];
    if (!istFliesstext(z.ablage, feld) || typeof ihres !== 'string') continue;
    // Unverändert, oder es ist das eigene Paket, dessen Bestätigung ausblieb.
    if (ihres === meins || gleich(ihres, v.basis[feld]) || ihres === v.gesendet?.[feld]) continue;
    vermerk = {
      ...vermerk,
      nr: `${vermerk.nr}+`,
      felder: { ...vermerk.felder, [feld]: beideTexte(typeof meins === 'string' ? meins : '', ihres) },
      basis: { ...vermerk.basis, [feld]: ihres },
    };
  }
  const zeile: Zeile = { ...z.daten, ...vermerk.felder, id: z.id };
  for (const k of vermerk.weg) delete zeile[k];
  return { zeile, vermerk };
}

/** Schreibt eine Seite in die Kopie; der neue Stand gilt nur mit ihr zusammen. */
function uebernehmen(zeilen: ServerZeile[], neu: Marke): Promise<boolean> {
  return transaktion<boolean>([...ABLAGEN, 'ausgang', 'meta'], 'readwrite', (s, ergebnis, sicher) => {
    let anders = false;
    ergebnis(false);
    for (const z of zeilen) {
      // Eine neuere Fassung der App kennt vielleicht Ablagen, die es hier nicht gibt.
      if (!ABLAGEN.includes(z.ablage)) continue;
      const vid = `${z.ablage}/${z.id}`;
      const vReq = s('ausgang').get(vid);
      const altReq = s(z.ablage).get(z.id);
      altReq.onsuccess = sicher(() => {
        const v = (vReq.result as Vermerk | undefined) ?? null;
        const { zeile, vermerk } = einarbeiten(z, v);
        if (vermerk !== v) {
          if (vermerk) s('ausgang').put(vermerk);
          else s('ausgang').delete(vid);
        }
        if (zeile === 'lassen' || gleich(zeile ?? undefined, altReq.result)) return;
        if (zeile) s(z.ablage).put(zeile);
        else s(z.ablage).delete(z.id);
        anders = true;
        ergebnis(anders);
      });
    }
    s('meta').put(neu);
  });
}

async function holen(server: Server): Promise<void> {
  let m = await marke();
  let anders = false;
  let abende = false;
  for (;;) {
    const zeilen = await server.holen(m.stand, SEITE);
    const letzte = zeilen.length < SEITE;
    if (zeilen.length === 0 && m.vollstaendig) break;
    m = { id: 'stand', stand: zeilen.at(-1)?.stand ?? m.stand, vollstaendig: m.vollstaendig || letzte };
    anders = (await uebernehmen(zeilen, m)) || anders;
    abende = abende || zeilen.some((z) => z.ablage === 'journal' && !z.geloescht);
    if (letzte) break;
  }
  if (abende) await abendeOhneDoppelte();
  if (anders) meldeFremdes();
}

// ─── Schicken ───────────────────────────────────────────────────────────────

/** Nach der Bestätigung: der Vermerk ist erledigt — außer für das, was sich
 *  während des Sendens noch einmal geändert hat. */
export function nachBestaetigung(jetzt: Vermerk, geschickt: Vermerk): Vermerk | null {
  if (jetzt.nr === geschickt.nr) return null;
  if (jetzt.geloescht || geschickt.geloescht) return { ...jetzt, gesendet: undefined };
  const felder = Object.fromEntries(Object.entries(jetzt.felder).filter(([k, w]) => !gleich(w, geschickt.felder[k])));
  const weg = jetzt.weg.filter((k) => !geschickt.weg.includes(k));
  if (Object.keys(felder).length === 0 && weg.length === 0) return null;
  return { ...jetzt, felder, weg, basis: { ...jetzt.basis, ...geschickt.felder }, gesendet: undefined, neu: undefined };
}

function vermerkeAendern(ids: string[], tun: (v: Vermerk) => Vermerk | null): Promise<void> {
  return transaktion<void>(['ausgang'], 'readwrite', (s, _, sicher) => {
    for (const id of ids) {
      const req = s('ausgang').get(id);
      req.onsuccess = sicher(() => {
        if (!req.result) return;
        const neu = tun(req.result as Vermerk);
        if (neu) s('ausgang').put(neu);
        else s('ausgang').delete(id);
      });
    }
  });
}

/** Postgres nimmt in Texten weder NUL noch halbe Emojis an — ein einziges
 *  solches Zeichen hielte sonst den ganzen Ausgangskorb auf. */
export const bereinigt = <T>(wert: T): T =>
  JSON.parse(
    JSON.stringify(wert, (_, w: unknown) =>
      typeof w === 'string'
        ? w.replace(/\0/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')
        : w,
    ),
  ) as T;

const alsAenderung = (v: Vermerk): Aenderung =>
  v.geloescht
    ? { ablage: v.ablage as Aenderung['ablage'], id: v.zid, geloescht: true }
    : bereinigt({ ablage: v.ablage as Aenderung['ablage'], id: v.zid, felder: v.felder, weg: v.weg, neu: v.neu });

async function paketSchicken(server: Server, paket: Vermerk[]): Promise<void> {
  const ids = paket.map((v) => v.id);
  const geschickt = new Map(paket.map((v) => [v.id, v]));
  // Vor dem Abschicken festhalten: bricht die Verbindung danach ab, hält die
  // nächste Runde das eigene Paket sonst für die Änderung eines anderen Geräts.
  await vermerkeAendern(ids, (v) => ({ ...v, gesendet: { ...v.gesendet, ...geschickt.get(v.id)?.felder } }));
  try {
    await server.senden(paket.map(alsAenderung));
  } catch (e) {
    if (!(e instanceof ServerFehler) || e.art !== 'abgelehnt') throw e;
    if (paket.length === 1) {
      await vermerkeAendern(ids, (v) => (v.nr === paket[0].nr ? { ...v, abgelehnt: true } : v));
      return;
    }
    // Einer darin ist faul. Halbieren, bis er allein steht; die anderen gehen durch.
    const mitte = paket.length >> 1;
    await paketSchicken(server, paket.slice(0, mitte));
    await paketSchicken(server, paket.slice(mitte));
    return;
  }
  await vermerkeAendern(ids, (v) => nachBestaetigung(v, geschickt.get(v.id) as Vermerk));
}

async function schicken(server: Server, welche: (ablage: Vermerk['ablage']) => boolean): Promise<boolean> {
  const offen = (await alle<Vermerk>('ausgang')).filter((v) => v.ablage !== 'dateien' && welche(v.ablage) && !v.abgelehnt);
  let paket: Vermerk[] = [];
  let zeichen = 0;
  for (const v of offen) {
    const n = JSON.stringify(v.felder).length;
    if (paket.length > 0 && (paket.length >= PAKET || zeichen + n > PAKET_ZEICHEN)) {
      await paketSchicken(server, paket);
      paket = [];
      zeichen = 0;
    }
    paket.push(v);
    zeichen += n;
  }
  if (paket.length > 0) await paketSchicken(server, paket);
  return offen.length > 0;
}

async function dateienSchicken(server: Server): Promise<void> {
  const offen = (await alle<Vermerk>('ausgang')).filter((v) => v.ablage === 'dateien' && !v.abgelehnt);
  for (const v of offen) {
    try {
      if (v.geloescht) await server.dateienLoeschen([v.zid]);
      else {
        const d = await hole<{ blob: Blob }>('dateien', v.zid);
        if (d) await server.dateiHochladen(v.zid, d.blob);
      }
    } catch (e) {
      if (!(e instanceof ServerFehler) || e.art !== 'abgelehnt') throw e;
      await vermerkeAendern([v.id], (x) => ({ ...x, abgelehnt: true }));
      continue;
    }
    await vermerkeAendern([v.id], (x) => (x.nr === v.nr ? null : x));
  }
}

// ─── Runden ─────────────────────────────────────────────────────────────────

async function zaehlen(): Promise<void> {
  const v = await alle<Vermerk>('ausgang');
  useAbgleich.setState({ offen: v.length, abgelehnt: v.filter((x) => x.abgelehnt).length });
}

/** Eine vollständige Runde. Wirft `ServerFehler`, wenn sie nicht zu Ende kam. */
export async function runde(server: Server): Promise<void> {
  useAbgleich.setState({ laeuft: true });
  try {
    await holen(server);
    // Texte zuerst, sie sind schnell. Fotos und Dokumente erst eintragen, wenn
    // ihre Datei dort liegt — sonst zeigte ein anderes Gerät ins Leere.
    const mitDatei = (a: string) => a === 'photos' || a === 'documents';
    const texte = await schicken(server, (a) => !mitDatei(a));
    await dateienSchicken(server);
    const anhaenge = await schicken(server, mitDatei);
    // Das Geschickte gleich wieder abholen: der Server hat es vielleicht mit
    // Feldern eines anderen Geräts zusammengeführt.
    if (texte || anhaenge) await holen(server);
    useAbgleich.setState({ zuletzt: Date.now(), problem: null });
  } catch (e) {
    useAbgleich.setState({ problem: e instanceof ServerFehler && e.art === 'anmeldung' ? 'anmeldung' : 'netz' });
    throw e;
  } finally {
    useAbgleich.setState({ laeuft: false });
    await zaehlen().catch(() => {});
  }
}

/** Sind mehrere Tabs offen, gleicht immer nur einer ab. */
export const rundeAllein = (server: Server): Promise<void> =>
  typeof navigator !== 'undefined' && navigator.locks
    ? (navigator.locks.request('stoa-abgleich', () => runde(server)) as Promise<void>)
    : runde(server);

/** Fotos und Dokumente anderer Geräte kommen erst, wenn man sie braucht. */
export async function dateiVomServer(server: Server | null, id: string): Promise<Blob | null> {
  const blob = await server?.dateiHolen(id).catch(() => null);
  if (!blob) return null;
  // Ist hier kein Platz mehr, zeigt die App sie trotzdem.
  await nurHier('dateien', { id, blob } as { id: string }).catch(() => {});
  return blob;
}
