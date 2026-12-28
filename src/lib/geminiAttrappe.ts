// geminiAttrappe.ts — ein nachgestelltes Google für die Tests: je Modell eine
// Reihe von Antworten, die der Reihe nach verbraucht werden.
import { setzeFetch } from './gemini';

export type Zug =
  /** Stücke der Antwort; `ende` ist das `finishReason` (null = Abriss). */
  | { teile: unknown[]; ende?: string | null; nachMs?: number; /** Die Leitung bleibt danach offen. */ offen?: boolean }
  | { status: number; fehler?: unknown; nachMs?: number }
  /** Verbindet sich, sagt aber nie etwas. */
  | 'schweigt'
  | 'offline';

export type Anfrage = { modell: string; body: Record<string, unknown> & { contents: { role: string; parts: Record<string, unknown>[] }[] }; kopf: Record<string, string>; url: string; abgebrochen: boolean };

export const text = (t: string) => ({ text: t });
export const ruf = (name: string, args: unknown, extra: object = {}) => ({ functionCall: { id: `id-${name}`, name, args }, ...extra });

export function google(plan: Record<string, Zug[]>, sonst: Zug = { status: 503 }) {
  const anfragen: Anfrage[] = [];
  const warte = (ms = 0) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
  setzeFetch((async (url: string, init: RequestInit) => {
    const modell = /models\/([^:]+):/.exec(url)?.[1] ?? '';
    const a: Anfrage = { modell, url, body: JSON.parse(String(init.body)), kopf: init.headers as Record<string, string>, abgebrochen: false };
    init.signal?.addEventListener('abort', () => (a.abgebrochen = true));
    anfragen.push(a);
    const zug = plan[modell]?.shift() ?? sonst;
    if (zug === 'offline') throw new TypeError('Failed to fetch');
    if (zug === 'schweigt') return { ok: true, status: 200, body: { getReader: () => ({ read: () => new Promise(() => {}) }) } };
    await warte(zug.nachMs);
    if ('status' in zug) return { ok: false, status: zug.status, text: async () => JSON.stringify({ error: zug.fehler ?? {} }) };
    const stuecke = zug.teile.map((t) => `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts: [t] } }] })}\n\n`);
    const ende = zug.ende === undefined ? 'STOP' : zug.ende;
    if (ende) stuecke.push(`data: ${JSON.stringify({ candidates: [{ finishReason: ende }] })}\n\n`);
    const codierer = new TextEncoder();
    return {
      ok: true,
      status: 200,
      body: {
        getReader: () => ({
          read: async () => (stuecke.length > 0 ? { done: false, value: codierer.encode(stuecke.shift()) } : zug.offen ? new Promise(() => {}) : { done: true, value: undefined }),
        }),
      },
    };
  }) as unknown as typeof fetch);
  return anfragen;
}
