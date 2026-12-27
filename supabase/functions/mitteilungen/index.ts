// Edge Function „mitteilungen" — zwei Aufrufer:
//
//  1. Die App (angemeldet) holt den öffentlichen Schlüssel, mit dem ein Browser
//     Mitteilungen abonniert. Gibt es noch keinen, entsteht er hier.
//  2. Die Datenbank (jede Minute, wenn etwas fällig ist) lässt verschicken.
//     Sie weist sich mit dem Geheimnis aus `app.versand` aus.
import { schluesselpaarErzeugen, senden, type Geraet } from './webpush.ts';

const URL_BASIS = Deno.env.get('SUPABASE_URL')!;

/** Neuere Projekte hinterlegen den Dienstschlüssel als JSON-Verzeichnis. */
function dienstschluessel(): string {
  const alt = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (alt) return alt;
  const neu = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
  return neu.default ?? Object.values(neu)[0] ?? '';
}
const DIENST = dienstschluessel();

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const antwort = (inhalt: unknown, status = 200) =>
  new Response(JSON.stringify(inhalt), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function rpc<T>(name: string, werte: object): Promise<T> {
  const r = await fetch(`${URL_BASIS}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: DIENST,
      // Die neuen Schlüssel sind keine JWTs und gehören nur in `apikey`.
      ...(DIENST.split('.').length === 3 ? { Authorization: `Bearer ${DIENST}` } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(werte),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`);
  const roh = await r.text();
  return (roh ? JSON.parse(roh) : null) as T;
}

type Abgeholt = {
  oeffentlich: string;
  privat: JsonWebKey;
  faellig: { user_id: string; tag: string; inhalt: Record<string, unknown>; geraete: Geraet[] }[];
};

async function verschicken(geheimnis: string): Promise<Response> {
  const a = await rpc<Abgeholt | null>('mitteilungen_abholen', { p_geheimnis: geheimnis });
  if (!a) return antwort({ fehler: 'nicht berechtigt' }, 401);
  let gesendet = 0;
  await Promise.all(
    a.faellig.map(async (m) => {
      // Der Dienst nimmt rund 4 KB; eine lange Notiz passt nicht hinein.
      const body = typeof m.inhalt.body === 'string' ? Array.from(m.inhalt.body).slice(0, 400).join('') : undefined;
      const title = Array.from(String(m.inhalt.title ?? 'Stoa')).slice(0, 200).join('');
      const klar = JSON.stringify({ ...m.inhalt, title, body, tag: m.tag });
      const e = await Promise.all(m.geraete.map((g) => senden(klar, g, a, URL_BASIS)));
      gesendet += e.filter((x) => x === 'gesendet').length;
      await Promise.all(m.geraete.filter((_, i) => e[i] === 'geraet-weg').map((g) => rpc('geraet_vergessen', { p_endpunkt: g.endpunkt })));
      if (!e.includes('gesendet') && e.includes('spaeter')) await rpc('mitteilung_zurueck', { p_user: m.user_id, p_tag: m.tag });
    }),
  );
  return antwort({ faellig: a.faellig.length, gesendet });
}

Deno.serve(async (anfrage) => {
  if (anfrage.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const geheimnis = anfrage.headers.get('x-stoa-geheimnis');
    if (geheimnis) return await verschicken(geheimnis);

    const ich = await fetch(`${URL_BASIS}/auth/v1/user`, {
      headers: { apikey: DIENST, Authorization: anfrage.headers.get('Authorization') ?? '' },
    });
    await ich.body?.cancel();
    if (!ich.ok) return antwort({ fehler: 'nicht angemeldet' }, 401);
    const neu = await schluesselpaarErzeugen();
    const schluessel = await rpc<string>('versand_einrichten', { p_url: URL_BASIS, p_oeffentlich: neu.oeffentlich, p_privat: neu.privat });
    return antwort({ schluessel });
  } catch (e) {
    console.error(e);
    return antwort({ fehler: 'intern' }, 500);
  }
});
