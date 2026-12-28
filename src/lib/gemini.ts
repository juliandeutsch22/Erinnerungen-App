// gemini.ts — der Weg zu Google: welches Modell, wie lange warten, was tun, wenn
// etwas schiefgeht. Was gefragt wird und was die Antwort bedeutet, steht in
// assistant.ts; hier geht es nur darum, dass überhaupt eine ankommt.
//
// Drei Dinge machen eine Antwort verlässlich:
//  · Kommt vom ersten Modell nach ein paar Sekunden nichts, läuft das nächste
//    NEBENHER los. Wer zuerst etwas sagt, gewinnt, der andere wird abgebrochen.
//    Nacheinander gewartet hieße: ein hängendes Modell kostet die volle Frist.
//  · Eine Antwort ist erst fertig, wenn Google „fertig“ sagt (`finishReason`).
//    Reißt sie vorher ab, wird neu gefragt statt der halbe Satz ausgegeben.
//  · Ein erschöpftes Kontingent gilt je Modell. Das nächste hat ein eigenes.

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

// Google zieht Modelle zurück (dann 404) oder leitet alte Namen STILL auf
// kleinere um — darum stehen hier nur aktuelle Namen, das schnellste gute
// zuerst. Stand der Modellseite: Dezember 2026.
export const MODEL_CHAIN = ['gemini-helium', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-flash-latest'];
/** Die kleinen Modelle sind nur Rückfall: sie scheitern still — eine schlechte
 *  Zuordnung meldet keinen Fehler. */
export const LITE_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];

/** Wie lange das Modell vor dem ersten Wort überlegen soll. */
export type Denkstufe = 'minimal' | 'low' | 'medium';

/** Ohne Lebenszeichen nach dieser Zeit läuft das nächste Modell nebenher an. */
const STAFFEL_MS = { minimal: 6_000, low: 8_000, medium: 14_000 } as const;
/** Bilder müssen erst hochgeladen werden; ein zweites Hochladen bremst das erste. */
const STAFFEL_BILD_MS = 20_000;
/** So lange darf EIN Modell bis zum ersten Wort brauchen … */
const VERSUCH_MS = 40_000;
/** … und so lange zwischen zwei Stücken schweigen. */
const STILLE_MS = 20_000;
/** Danach ist Schluss, egal wie viele Auswege es noch gäbe. */
const GESAMT_MS = 75_000;
const RUNDEN = 3;
/** Ein Minutenlimit wird abgewartet, wenn es so bald vorbei ist. */
const WARTEN_MAX_MS = 20_000;
const SPERRE_TAG_MS = 60 * 60_000;
const SPERRE_MINUTE_MS = 60_000;

export type ToolCall = {
  /** Kennung des Aufrufs — die Antwort darauf muss sie wieder tragen. */
  id?: string;
  name: string;
  args: Record<string, unknown>;
};

export type Rohantwort = {
  text: string;
  calls: ToolCall[];
  /** Die Teile des Modells UNVERÄNDERT, samt Denk-Signaturen: sie müssen in der
   *  nächsten Werkzeug-Runde genau so zurück, sonst lehnt Google mit 400 ab. */
  parts: unknown[];
  /** Die Antwort endete am Längenlimit oder riss trotz neuer Versuche ab. */
  unvollstaendig: boolean;
  modell: string;
};

// ——— Fehler ———

/** Was Google im Fehler-Körper mitschickt — soweit es uns interessiert. */
export type GeminiFehler = {
  status?: string;
  message?: string;
  reason?: string;
  /** Kennungen der verletzten Limits, z. B. „…PerDay…“ oder „…PerMinute…“. */
  quotas?: string[];
  warteMs?: number;
};

const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const objekt = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
const liste = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function leseFehler(error: unknown): GeminiFehler {
  const e = objekt(error);
  const details = liste(e.details).map(objekt);
  const warte = /^(\d+(?:\.\d+)?)s$/.exec(details.map((d) => text(d.retryDelay)).find(Boolean) ?? '');
  const quotas = details.flatMap((d) => liste(d.violations)).map((v) => text(objekt(v).quotaId)).filter((q): q is string => !!q);
  return {
    status: text(e.status),
    message: text(e.message),
    reason: details.map((d) => text(d.reason)).find(Boolean),
    ...(quotas.length > 0 ? { quotas } : {}),
    ...(warte ? { warteMs: Math.ceil(Number(warte[1]) * 1000) } : {}),
  };
}

/** Den Fehler-Körper von Gemini lesen. Defensiv: bei allem Unerwarteten leer. */
export function parseGeminiFehler(roh: string): GeminiFehler {
  try {
    return leseFehler(objekt(JSON.parse(roh)).error);
  } catch {
    return {};
  }
}

/** Ist das Tageskontingent weg? Sonst ist es ein Limit je Minute und geht vorbei. */
export const istTageslimit = (g: GeminiFehler): boolean =>
  (g.quotas ?? []).some((q) => /perday/i.test(q)) || /per day|daily/i.test(g.message ?? '');

/**
 * Sagt der Fehler-Körper, dass der SCHLÜSSEL das Problem ist?
 *
 * **HTTP 400 ist kein Anmelde-Fehler.** Google antwortet damit sowohl auf einen
 * ungültigen Schlüssel als auch auf jede Anfrage, die ihm formal nicht passt.
 * Beides gleich zu melden schickt den Nutzer an die falsche Stelle.
 */
export function istSchluesselFehler(status: number, grund: GeminiFehler = {}): boolean {
  if (status === 401 || status === 403) return true;
  if (status !== 400) return false;
  if (grund.reason === 'API_KEY_INVALID') return true;
  if (grund.status === 'UNAUTHENTICATED' || grund.status === 'PERMISSION_DENIED') return true;
  return /api[ _-]?key/i.test(grund.message ?? '');
}

/** Googles Meldung ist englisch und kann lang sein — gekürzt, aber unverfälscht. */
function kurzeMeldung(m: string): string {
  const eine = m.replace(/\s+/g, ' ').trim();
  return eine.length > 160 ? `${eine.slice(0, 157)}…` : eine;
}

/**
 * Fehler in eine ruhige deutsche Meldung übersetzen.
 *
 * ⚠️ „Schlüssel“ darf nur vorkommen, wo der Schlüssel wirklich das Problem ist:
 * `betrifftSchluessel` entscheidet daran, ob der Weg zum Portal angeboten wird.
 */
export function describeError(status: number, grund: GeminiFehler = {}): string {
  if (istSchluesselFehler(status, grund)) return 'Der API-Schlüssel wurde abgelehnt. Prüfe ihn in den Einstellungen.';
  if (status === 400 && grund.status === 'FAILED_PRECONDITION')
    return `Google erlaubt die Nutzung mit diesem Konto gerade nicht${grund.message ? ` (${kurzeMeldung(grund.message)})` : ''}.`;
  if (status === 400) {
    const grundText = grund.message ? ` (${kurzeMeldung(grund.message)})` : '';
    return (
      `Gemini hat die Anfrage abgelehnt${grundText}. ` +
      'Das liegt an der Anfrage, nicht an deiner Einrichtung — versuch es noch einmal, ' +
      'und wenn es bleibt, melde diese Meldung.'
    );
  }
  if (status === 402) return 'Das Guthaben im Google-Konto ist aufgebraucht. Lade es in Google AI Studio auf.';
  if (status === 404)
    return 'Kein verfügbares Gemini-Modell gefunden — auch die Alternativen nicht. Prüfe, ob der Schlüssel wirklich bei Google AI Studio erstellt wurde.';
  if (status === 429)
    return istTageslimit(grund)
      ? 'Das kostenlose Tages-Kontingent bei Google ist aufgebraucht. Es erneuert sich jeden Tag gegen 9 Uhr früh.'
      : 'Zu viele Anfragen in kurzer Zeit — das Minuten-Kontingent bei Google ist erschöpft. In einer Minute geht es wieder.';
  if (status >= 500)
    return 'Gemini ist gerade überlastet — die App hat es mit mehreren Modellen probiert. In ein paar Minuten erneut versuchen.';
  return `Anfrage fehlgeschlagen (HTTP ${status}).`;
}

const NETZ = 'Keine Verbindung — bist du online?';
const ZEIT = 'Zeitüberschreitung — der Dienst antwortet nicht. Erneut versuchen.';

type FehlerArt = 'http' | 'netz' | 'zeit' | 'leer' | 'gesperrt';

export class GeminiFehlschlag extends Error {
  constructor(
    message: string,
    readonly art: FehlerArt,
    /** Kein weiterer Versuch hilft — auch nicht mit einem anderen Modell. */
    readonly endgueltig = false,
    readonly status = 0,
    readonly grund: GeminiFehler = {},
  ) {
    super(message);
  }
}

/** Der Nutzer hat angehalten — das ist kein Fehler und wird nicht gemeldet. */
export class Abgebrochen extends Error {
  constructor() {
    super('Angehalten.');
  }
}

function httpFehler(status: number, grund: GeminiFehler): GeminiFehlschlag {
  const endgueltig = status === 402 || istSchluesselFehler(status, grund) || status === 400;
  return new GeminiFehlschlag(describeError(status, grund), 'http', endgueltig, status, grund);
}

// ——— Antwort lesen ———

type Kandidat = { content?: { parts?: unknown[] }; finishReason?: string };
const kandidat = (event: unknown): Kandidat => objekt(liste(objekt(event).candidates)[0]) as Kandidat;
const teile = (event: unknown): Record<string, unknown>[] => liste(kandidat(event).content?.parts).map(objekt);

/** Text eines Stream-Ereignisses — OHNE trim (führende Leerzeichen gehören zum
 *  Wortabstand) und ohne Gedanken-Zusammenfassungen (`thought`). */
export const extractChunkText = (event: unknown): string =>
  teile(event)
    .filter((p) => p.thought !== true)
    .map((p) => text(p.text) ?? '')
    .join('');

/** Werkzeug-Aufrufe aus einem Stream-Ereignis ziehen. */
export function extractCalls(event: unknown): ToolCall[] {
  return teile(event).flatMap((p) => {
    const fc = objekt(p.functionCall);
    const name = text(fc.name);
    if (!name) return [];
    const id = text(fc.id);
    return [{ ...(id ? { id } : {}), name, args: objekt(fc.args) }];
  });
}

/** Zerlegt rohe Text-Stücke in Ereignisse (`data: {json}` je Zeile); Grenzen
 *  liegen auch mitten in einer Zeile — der Puffer hält den Rest. */
export function createSseParser(): { push: (chunk: string) => unknown[]; flush: () => unknown[] } {
  let puffer = '';
  const lies = (zeile: string): unknown[] => {
    if (!zeile.startsWith('data:')) return [];
    const inhalt = zeile.slice(5).trim();
    if (inhalt.length === 0 || inhalt === '[DONE]') return [];
    try {
      return [JSON.parse(inhalt) as unknown];
    } catch {
      return [];
    }
  };
  return {
    push(chunk) {
      puffer += chunk;
      const zeilen = puffer.split('\n');
      puffer = zeilen.pop() ?? '';
      return zeilen.flatMap((z) => lies(z.replace(/\r$/, '')));
    },
    flush() {
      const rest = lies(puffer.replace(/\r$/, ''));
      puffer = '';
      return rest;
    },
  };
}

/** Gründe, aus denen Google eine Antwort verweigert — neu fragen hilft nicht. */
const VERWEIGERT = /^(SAFETY|BLOCKLIST|PROHIBITED_CONTENT|SPII|RECITATION|IMAGE_SAFETY)$/;

/** Wirft, wenn das Ereignis selbst einen Fehler meldet. */
function pruefeEreignis(event: unknown): void {
  const fehler = objekt(event).error;
  if (fehler) throw httpFehler(Number(objekt(fehler).code) || 500, leseFehler(fehler));
  const gesperrt = text(objekt(objekt(event).promptFeedback).blockReason);
  if (gesperrt || VERWEIGERT.test(kandidat(event).finishReason ?? ''))
    throw new GeminiFehlschlag('Google hat auf diese Anfrage keine Antwort gegeben. Formuliere sie etwas anders.', 'http', true);
}

const sagtEtwas = (event: unknown): boolean => extractChunkText(event).length > 0 || extractCalls(event).length > 0;

// ——— Anfrage auf das Modell zuschneiden ———

/** Diese Modelle können fast ohne Nachdenken antworten, die übrigen ab „low“. */
const KANN_MINIMAL = /helium|flash-lite|3\.6-flash/;

export function denkstufeFuer(modell: string, wunsch: Denkstufe): string {
  return wunsch === 'minimal' && !KANN_MINIMAL.test(modell) ? 'low' : wunsch;
}

/** Ersetzt die Werkzeuge, wenn ein Modell sie ablehnt: derselbe Inhalt als Block. */
const OHNE_WERKZEUGE =
  '\n\nHINWEIS: Funktionen stehen gerade nicht zur Verfügung. Statt „vorschlagen“ aufzurufen, hänge ans Ende ' +
  'der Antwort genau einen Block an: ```stoa-aktionen, dann ein JSON-Objekt mit den Feldern aufgaben, termine, ' +
  'listen, aenderungen, terminAenderungen, notizAenderungen, listenAenderungen, personen, checkliste, notizen, dann ```. ' +
  'In den Änderungen steht „handle“ für das Kürzel des Eintrags; „listenAenderungen“ und „personen“ nennen „name“. ' +
  'Weitere Felder: titel, datum, start, ende, ort, absagen (Termine); titel, anhaengen, ersetzen [{alt, neu}], papierkorb (Notizen); ' +
  'titel, datum, zeit, liste, erledigt, papierkorb (Aufgaben).';

/**
 * Der Körper für ein Modell. `zahm` zählt, wie viel Feinsteuerung schon als
 * Ursache eines 400ers ausgeschlossen wurde: 1 ohne Denkstufe, 2 auch ohne
 * Antwort-Schema, 3 auch ohne Werkzeuge. Lieber schlichter fragen als gar nicht.
 */
export function zuschneiden(body: Record<string, unknown>, modell: string, denken: Denkstufe, zahm = 0): Record<string, unknown> {
  const { responseJsonSchema, ...config } = objekt(body.generationConfig);
  const { tools, toolConfig, ...rest } = body;
  const system = liste(objekt(body.systemInstruction).parts);
  return {
    ...rest,
    ...(tools && zahm < 3 ? { tools } : {}),
    ...(toolConfig && zahm < 2 ? { toolConfig } : {}),
    ...(tools && zahm >= 3 ? { systemInstruction: { parts: [...system, { text: OHNE_WERKZEUGE }] } } : {}),
    generationConfig: {
      ...config,
      ...(responseJsonSchema && zahm < 2 ? { responseJsonSchema } : {}),
      ...(zahm < 1 ? { thinkingConfig: { thinkingLevel: denkstufeFuer(modell, denken) } } : {}),
    },
  };
}

// ——— Was wir über die Modelle gelernt haben (nur für diesen App-Lauf) ———

type Wissen = { schluessel: string; weg: Set<string>; gesperrtBis: Map<string, GeminiFehlschlag & { bis: number }>; zahm: Map<string, number>; entdeckt: string[] };
const leeresWissen = (schluessel: string): Wissen => ({ schluessel, weg: new Set(), gesperrtBis: new Map(), zahm: new Map(), entdeckt: [] });
let wissen = leeresWissen('');

/** Nur für Tests: vergessen, was die letzte Probe gelernt hat. */
export const vergissModelle = () => {
  wissen = leeresWissen('');
};

let merkeModell: ((modell: string) => void) | null = null;
let zuletzt = '';
/** Wird mit dem Modell gerufen, das gerade geantwortet hat (für die Einstellungen). */
export function setModelPersister(fn: (modell: string) => void): void {
  merkeModell = fn;
}

/** Modell-Liste des Dienstes → die besten Gratis-Modelle, neueste zuerst.
 *  Spezialmodelle (Bild, Ton, Live, Vorschau …) und die nur bezahlten bleiben
 *  außen vor. */
export function pickModelsFromList(response: unknown): string[] {
  const namen = liste(objekt(response).models)
    .map(objekt)
    .filter((m) => liste(m.supportedGenerationMethods).includes('generateContent'))
    .map((m) => (text(m.name) ?? '').replace(/^models\//, ''))
    .filter((n) => n.startsWith('gemini-') && !/(embedding|image|banana|tts|audio|live|omni|exp|preview|robotics|computer)/.test(n));
  // Gibt es keines der schnellen mehr, ist ein anderes besser als keines.
  const schnelle = namen.filter((n) => /flash|helium/.test(n));
  // Helium steht ohne Nummer da und gehört nach vorn, die Lite-Modelle ans Ende.
  const rang = (n: string) =>
    (n.includes('lite') ? 0 : 1000) + (n.includes('helium') ? 500 : Number(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? 0) * 10);
  return [...new Set(schnelle.length > 0 ? schnelle : namen)].sort((a, b) => rang(b) - rang(a)).slice(0, 4);
}

// ——— Netz ———

// Das fetch von React Native kann keine Antwort stückweise lesen, das von Expo
// schon. Erst bei Bedarf geladen, damit die reine Logik ohne Expo testbar ist.
let holen: typeof fetch | null = null;
export function setzeFetch(fn: typeof fetch | null): void {
  holen = fn;
}
function streamFetch(): typeof fetch {
  if (holen === null) {
    try {
      holen = (require('expo/fetch') as { fetch: unknown }).fetch as typeof fetch;
    } catch {
      holen = fetch;
    }
  }
  return holen;
}

const schlafe = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Abgebrochen());
    const halt = () => {
      clearTimeout(t);
      reject(new Abgebrochen());
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', halt);
      resolve();
    }, ms);
    signal?.addEventListener('abort', halt);
  });

/** Ein Versprechen mit Frist und Abbruch — `fetch` allein beachtet nicht überall
 *  beides, sobald der Körper schon läuft. */
function mitFrist<T>(p: Promise<T>, ms: number, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const ende = (fn: () => void) => {
      clearTimeout(t);
      signal.removeEventListener('abort', halt);
      fn();
    };
    const halt = () => ende(() => reject(new Abgebrochen()));
    const t = setTimeout(() => ende(() => reject(new GeminiFehlschlag(ZEIT, 'zeit'))), ms);
    if (signal.aborted) return halt();
    signal.addEventListener('abort', halt);
    p.then(
      (v) => ende(() => resolve(v)),
      (e: unknown) => ende(() => reject(e instanceof GeminiFehlschlag ? e : new GeminiFehlschlag(NETZ, 'netz'))),
    );
  });
}

/** Eine laufende Antwort, von der das erste Wort schon da ist. */
type Strom = { modell: string; stop: AbortController; erste: unknown[]; weiter: () => Promise<unknown[] | null> };

/** Ein Modell fragen und warten, bis es etwas SAGT. Ein bloßes „200“ zählt nicht:
 *  auch danach kann die Leitung stumm bleiben. */
async function versuche(modell: string, apiKey: string, anfrage: Anfrage, stop: AbortController): Promise<Strom> {
  const frist = Date.now() + VERSUCH_MS;
  const rest = () => Math.max(1, frist - Date.now());
  let zahm = wissen.zahm.get(modell) ?? 0;
  let res: Response;
  for (;;) {
    res = await mitFrist(
      streamFetch()(`${API_BASE}/models/${modell}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(zuschneiden(anfrage.body, modell, anfrage.denken, zahm)),
        signal: stop.signal,
      }),
      rest(),
      stop.signal,
    );
    if (res.ok) break;
    const grund = parseGeminiFehler(await mitFrist(res.text(), rest(), stop.signal).catch(() => ''));
    const formfehler =
      res.status === 400 && !istSchluesselFehler(400, grund) && grund.status !== 'FAILED_PRECONDITION' && !/thought.?signature/i.test(grund.message ?? '');
    if (!formfehler || zahm >= 3) throw httpFehler(res.status, grund);
    zahm += 1;
  }
  wissen.zahm.set(modell, zahm);

  const parser = createSseParser();
  // Das letzte Ereignis kommt nicht immer mit Zeilenende.
  const schlussrest = () => {
    const rest = parser.flush();
    return rest.length > 0 ? rest : null;
  };
  const strom = (res as { body?: ReadableStream<Uint8Array> | null }).body;
  let weiter: (ms: number) => Promise<unknown[] | null>;
  if (strom && typeof strom.getReader === 'function' && typeof TextDecoder === 'function') {
    const leser = strom.getReader();
    const decoder = new TextDecoder();
    let anfang = '';
    weiter = async (ms) => {
      const stueck = await mitFrist(leser.read(), ms, stop.signal);
      if (stueck.done) return schlussrest();
      const roh = decoder.decode(stueck.value, { stream: true });
      if (anfang.length < 20) anfang += roh;
      pruefeAnmeldeseite(anfang);
      return parser.push(roh);
    };
  } else {
    let gelesen = false;
    weiter = async (ms) => {
      if (gelesen) return schlussrest();
      gelesen = true;
      const roh = await mitFrist(res.text(), ms, stop.signal);
      pruefeAnmeldeseite(roh);
      return parser.push(roh);
    };
  }

  const erste: unknown[] = [];
  for (;;) {
    // Bis zum ersten Wort zählt die Frist des Versuchs: Nachdenken ist still.
    const neu = await weiter(rest());
    (neu ?? []).forEach(pruefeEreignis);
    erste.push(...(neu ?? []));
    if (erste.some(sagtEtwas)) return { modell, stop, erste, weiter: () => weiter(STILLE_MS) };
    if (neu === null || erste.some((e) => kandidat(e).finishReason)) throw new GeminiFehlschlag('Leere Antwort erhalten — versuch es nochmal.', 'leer');
  }
}

/** Hotel, Bahn, Café: die Anmeldeseite des WLANs antwortet mit 200 und HTML. */
function pruefeAnmeldeseite(anfang: string): void {
  if (anfang.trimStart().startsWith('<'))
    throw new GeminiFehlschlag('Unerwartete Antwort — hängst du in einer WLAN-Anmeldeseite fest?', 'netz', true);
}

/** Den Rest der Antwort lesen. `fertig` nur, wenn Google sie selbst beendet hat. */
async function lies(strom: Strom, onDelta?: (delta: string) => void): Promise<Rohantwort & { fertig: boolean }> {
  const out = { text: '', calls: [] as ToolCall[], parts: [] as unknown[], unvollstaendig: false, modell: strom.modell, fertig: false };
  const nimm = (events: unknown[]) => {
    for (const e of events) {
      pruefeEreignis(e);
      const delta = extractChunkText(e);
      if (delta) {
        out.text += delta;
        onDelta?.(delta);
      }
      out.calls.push(...extractCalls(e));
      out.parts.push(...teile(e).filter((p) => p.thought !== true && (p.text !== '' || p.thoughtSignature)));
      const ende = kandidat(e).finishReason;
      if (ende === 'MAX_TOKENS') out.unvollstaendig = true;
      // MALFORMED_FUNCTION_CALL & Co.: beendet, aber unbrauchbar → neu fragen.
      if (ende === 'STOP' || ende === 'MAX_TOKENS') out.fertig = true;
    }
  };
  nimm(strom.erste);
  try {
    // Mit dem Schlusszeichen ist alles da; auf das Zufallen der Leitung zu warten
    // hielte die Antwort nur auf.
    while (!out.fertig) {
      const s = await strom.weiter();
      if (s === null) break;
      nimm(s);
    }
  } catch (e) {
    if (e instanceof Abgebrochen || (e instanceof GeminiFehlschlag && e.endgueltig)) throw e;
    // Abgerissen: `fertig` bleibt falsch, der Aufrufer fragt neu.
  }
  out.text = out.text.trim();
  return out;
}

export type Anfrage = { body: Record<string, unknown>; denken: Denkstufe; bilder?: boolean };

export type FrageOptionen = {
  onDelta?: (delta: string) => void;
  /** Das bisher Gelieferte gilt nicht mehr — es wird neu geantwortet. */
  onNeu?: () => void;
  signal?: AbortSignal;
  /** Zuerst dieses Modell: Signaturen einer Werkzeug-Runde gehören zu ihm. */
  zuerst?: string;
  /** Nur die kleinen Modelle (Chat-Titel). */
  nurKlein?: boolean;
};

/**
 * Mehrere Modelle, eine Antwort: eins nach dem anderen anstoßen, aber überlappend.
 * Scheitert eins, kommt sofort das nächste; schweigt eins, kommt das nächste dazu.
 */
function rennen(modelle: string[], staffelMs: number, start: (modell: string, stop: AbortController) => Promise<Strom>, restMs: number, signal: AbortSignal | undefined): Promise<Strom> {
  return new Promise((resolve, reject) => {
    const laufend = new Set<AbortController>();
    const fehler: GeminiFehlschlag[] = [];
    let naechstes = 0;
    let vorbei = false;
    let wecker: ReturnType<typeof setTimeout> | undefined;
    const beende = (fn: () => void, behalte?: AbortController) => {
      if (vorbei) return;
      vorbei = true;
      clearTimeout(wecker);
      clearTimeout(schluss);
      signal?.removeEventListener('abort', halt);
      for (const c of laufend) if (c !== behalte) c.abort();
      fn();
    };
    const halt = () => beende(() => reject(new Abgebrochen()));
    const schluss = setTimeout(() => beende(() => reject(fehler.length > 0 ? wichtigster(fehler) : new GeminiFehlschlag(ZEIT, 'zeit'))), restMs);
    const stosseAn = () => {
      clearTimeout(wecker);
      if (vorbei) return;
      if (naechstes >= modelle.length) {
        if (laufend.size === 0) beende(() => reject(wichtigster(fehler)));
        return;
      }
      const modell = modelle[naechstes++];
      const stop = new AbortController();
      laufend.add(stop);
      start(modell, stop).then(
        (s) => beende(() => resolve(s), stop),
        (e: unknown) => {
          laufend.delete(stop);
          if (vorbei) return;
          const f = e instanceof GeminiFehlschlag ? e : new GeminiFehlschlag(NETZ, 'netz');
          lerne(modell, f);
          fehler.push(f);
          // Ohne Netz ist jedes Modell gleich weit weg: die Runde ist um.
          if (f.endgueltig || (f.art === 'netz' && laufend.size === 0)) beende(() => reject(f));
          else stosseAn();
        },
      );
      if (laufend.size < 2) wecker = setTimeout(stosseAn, staffelMs);
    };
    if (signal?.aborted) return halt();
    signal?.addEventListener('abort', halt);
    stosseAn();
  });
}

/** Welche von mehreren Absagen sagt dem Nutzer am meisten? */
function wichtigster(fehler: GeminiFehlschlag[]): GeminiFehlschlag {
  const rang = (f: GeminiFehlschlag) => (f.status === 429 ? 3 : f.status >= 500 ? 2 : f.status === 404 ? 0 : 1);
  return [...fehler].sort((a, b) => rang(b) - rang(a))[0] ?? new GeminiFehlschlag(NETZ, 'netz');
}

function lerne(modell: string, f: GeminiFehlschlag): void {
  if (f.status === 404) wissen.weg.add(modell);
  if (f.status === 429) {
    const ms = istTageslimit(f.grund) ? SPERRE_TAG_MS : (f.grund.warteMs ?? SPERRE_MINUTE_MS);
    wissen.gesperrtBis.set(modell, Object.assign(f, { bis: Date.now() + ms }));
  }
}

/** Beim Dienst nachfragen, was es gibt — das letzte Netz, wenn alle Namen weg sind. */
async function entdecke(apiKey: string): Promise<string[]> {
  const stop = new AbortController();
  try {
    const res = await mitFrist(fetch(`${API_BASE}/models?pageSize=1000`, { headers: { 'x-goog-api-key': apiKey }, signal: stop.signal }), 10_000, stop.signal);
    return res.ok ? pickModelsFromList(JSON.parse(await res.text())) : [];
  } catch {
    stop.abort();
    return [];
  }
}

/** EINE Antwort holen, mit allen Auswegen. Wirft mit deutscher Meldung. */
export async function fragModell(apiKey: string, anfrage: Anfrage, opts: FrageOptionen = {}): Promise<Rohantwort> {
  const { onDelta, onNeu, signal, zuerst, nurKlein } = opts;
  if (wissen.schluessel !== apiKey) wissen = leeresWissen(apiKey);
  const schluss = Date.now() + GESAMT_MS;
  const staffel = anfrage.bilder ? STAFFEL_BILD_MS : STAFFEL_MS[anfrage.denken];
  let fehler: GeminiFehlschlag | null = null;
  let halb: Rohantwort | null = null;
  // Ein Modell, das gerade mitten im Satz abriss, kommt als letztes wieder dran.
  const hinten: string[] = [];

  for (let runde = 0; runde < RUNDEN && Date.now() < schluss; runde += 1) {
    if (signal?.aborted) throw new Abgebrochen();
    const alle = [...new Set([...(zuerst ? [zuerst] : []), ...(nurKlein ? [] : MODEL_CHAIN), ...LITE_CHAIN, ...wissen.entdeckt])];
    const da = alle.filter((m) => !wissen.weg.has(m));
    const frei = da.filter((m) => (wissen.gesperrtBis.get(m)?.bis ?? 0) <= Date.now());
    if (da.length > 0 && frei.length === 0) {
      const sperren = da.map((m) => wissen.gesperrtBis.get(m)!).sort((a, b) => a.bis - b.bis);
      const warten = sperren[0].bis - Date.now();
      if (warten > WARTEN_MAX_MS || Date.now() + warten >= schluss) throw fehler ?? sperren[0];
      await schlafe(warten + 50, signal);
      continue;
    }
    if (frei.length === 0) {
      wissen.entdeckt = await entdecke(apiKey);
      if (wissen.entdeckt.every((m) => wissen.weg.has(m))) throw fehler ?? httpFehler(404, {});
      continue;
    }

    const reihe = [...frei.filter((m) => !hinten.includes(m)), ...frei.filter((m) => hinten.includes(m))];
    try {
      const strom = await rennen(reihe, staffel, (m, stop) => versuche(m, apiKey, anfrage, stop), schluss - Date.now(), signal);
      const halt = () => strom.stop.abort();
      signal?.addEventListener('abort', halt);
      try {
        const { fertig, ...antwort } = await lies(strom, onDelta);
        if (fertig && (antwort.text || antwort.calls.length > 0)) {
          if (zuletzt !== strom.modell) merkeModell?.((zuletzt = strom.modell));
          return antwort;
        }
        if (antwort.text.length > (halb?.text.length ?? 0)) halb = { ...antwort, calls: [], unvollstaendig: true };
        fehler = new GeminiFehlschlag('Die Antwort brach ab — versuch es nochmal.', 'leer');
        hinten.push(strom.modell);
        onNeu?.();
      } finally {
        signal?.removeEventListener('abort', halt);
        strom.stop.abort();
      }
      continue; // Abgerissen: sofort das nächste Modell, ohne Pause.
    } catch (e) {
      if (!(e instanceof GeminiFehlschlag) || e.endgueltig) throw e;
      fehler = e;
      if (e.status === 404) continue; // Alle Namen weg — die nächste Runde fragt nach neuen.
    }
    if (runde < RUNDEN - 1) await schlafe(800 * 2 ** runde + Math.random() * 400, signal);
  }
  // Dreimal abgerissen: der längste Anfang ist mehr wert als eine Absage.
  if (halb) {
    onDelta?.(halb.text);
    return halb;
  }
  throw fehler ?? new GeminiFehlschlag(ZEIT, 'zeit');
}
