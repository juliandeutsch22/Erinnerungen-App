// server.web.ts — die Web-App spricht mit Supabase.
//
// Adresse und Schlüssel backt der Bau ein (.env bzw. der GitHub-Ablauf). Der
// Schlüssel ist öffentlich: was die Daten schützt, sind die Zugriffsregeln der
// Datenbank (supabase/migrations), nicht seine Geheimhaltung.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { type Server, ServerFehler, type ServerZeile, SITZUNG_KEY } from './serverTyp';

const URL_BASIS = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SCHLUESSEL = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const EIMER = 'dateien';

/** Ohne Frist hinge eine Anfrage im Funkloch minutenlang und mit ihr alles
 *  dahinter. Dateien dürfen länger brauchen. */
const mitFrist: typeof fetch = (eingabe, init) => {
  if (init?.signal) return fetch(eingabe, init);
  const adresse = typeof eingabe === 'string' ? eingabe : eingabe instanceof URL ? eingabe.href : eingabe.url;
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), adresse.includes('/storage/') ? 300_000 : 20_000);
  return fetch(eingabe, { ...init, signal: abbruch.signal }).finally(() => clearTimeout(uhr));
};

export const supabase: SupabaseClient | null =
  URL_BASIS && SCHLUESSEL
    ? createClient(URL_BASIS, SCHLUESSEL, { auth: { storageKey: SITZUNG_KEY, flowType: 'implicit' }, global: { fetch: mitFrist } })
    : null;

function client(): SupabaseClient {
  if (!supabase) throw new ServerFehler('netz', 'kein Server eingerichtet');
  return supabase;
}

export function alsFehler(status: number, code: string | undefined, text: string): ServerFehler {
  // Postgres-Fehlerklassen 22 und 23: dieser Inhalt geht nie durch.
  if (code && /^2[23]/.test(code)) return new ServerFehler('abgelehnt', text);
  if (status === 401 || status === 403 || code === '28000' || code === '42501') return new ServerFehler('anmeldung', text);
  if (status === 413) return new ServerFehler('abgelehnt', text);
  return new ServerFehler('netz', text);
}

type SpeicherFehler = { message: string; status?: number; statusCode?: string };
const alsSpeicherFehler = (e: SpeicherFehler) => alsFehler(Number(e.statusCode ?? e.status ?? 0), undefined, e.message);

/** Der eigene Ordner — ohne Netz aus der abgelegten Sitzung. */
async function pfad(name: string): Promise<string> {
  const { data } = await client().auth.getSession();
  if (!data.session) throw new ServerFehler(navigator.onLine ? 'anmeldung' : 'netz', 'keine Sitzung');
  return name ? `${data.session.user.id}/${name}` : data.session.user.id;
}

export const server: Server | null = supabase && {
  async senden(aenderungen) {
    const { error, status } = await client().rpc('aendern', { p_aenderungen: aenderungen });
    if (error) throw alsFehler(status, error.code, error.message);
  },
  async holen(abStand, limit) {
    // Ohne gültige Sitzung kommt keine Zeile, sondern ein Fehler: `anon` darf nichts lesen.
    const { data, error, status } = await client()
      .from('zeilen')
      .select('ablage,id,daten,geloescht,stand')
      .gt('stand', abStand)
      .order('stand')
      .limit(limit);
    if (error) throw alsFehler(status, error.code, error.message);
    return data as ServerZeile[];
  },
  async dateiHochladen(name, blob) {
    const { error } = await client()
      .storage.from(EIMER)
      .upload(await pfad(name), blob, { upsert: true, contentType: blob.type || 'application/octet-stream', cacheControl: '31536000' });
    if (error) throw alsSpeicherFehler(error);
  },
  async dateiHolen(name) {
    const { data, error } = await client().storage.from(EIMER).download(await pfad(name));
    if (error) return null;
    return data;
  },
  async dateienLoeschen(namen) {
    const { error } = await client().storage.from(EIMER).remove(await Promise.all(namen.map(pfad)));
    if (error) throw alsSpeicherFehler(error);
  },
  async dateienAuflisten(ordner) {
    const { data, error } = await client().storage.from(EIMER).list(await pfad(ordner));
    if (error) throw alsSpeicherFehler(error);
    return data.map((d) => d.name);
  },
};
