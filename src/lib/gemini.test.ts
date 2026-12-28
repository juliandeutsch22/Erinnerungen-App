// gemini.test.ts — der Weg zu Google: welches Modell, was bei Überlast, Abriss,
// Kontingent und Formfehlern. Das sind die Fälle, in denen der Assistent
// „manchmal nicht ging“.
import {
  Abgebrochen, type Anfrage, createSseParser as parser, denkstufeFuer, describeError, extractCalls, extractChunkText, fragModell, istSchluesselFehler, LITE_CHAIN,
  MODEL_CHAIN, parseGeminiFehler, pickModelsFromList, vergissModelle, zuschneiden,
} from './gemini';
import { google, ruf, text } from './geminiAttrappe';

/** Der Parser liefert Ereignisse; hier interessiert ihr Text. */
const createSseParser = () => {
  const p = parser();
  return { push: (c: string) => p.push(c).map(extractChunkText), flush: () => p.flush().map(extractChunkText) };
};

describe('createSseParser / extractChunkText — Streaming', () => {
  const event = (text: string) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n`;

  it('extrahiert Chunk-Text OHNE trim (Wortabstände bleiben erhalten)', () => {
    expect(extractChunkText({ candidates: [{ content: { parts: [{ text: ' Welt' }] } }] })).toBe(' Welt');
    expect(extractChunkText({ kaputt: true })).toBe('');
    expect(extractChunkText(null)).toBe('');
  });

  it('liefert Deltas aus vollständigen data-Zeilen', () => {
    const p = createSseParser();
    expect(p.push(event('Hallo') + event(' Welt'))).toEqual(['Hallo', ' Welt']);
  });

  it('puffert Chunk-Grenzen mitten in einer Zeile', () => {
    const p = createSseParser();
    const line = event('Zusammen');
    expect(p.push(line.slice(0, 20))).toEqual([]);
    expect(p.push(line.slice(20))).toEqual(['Zusammen']);
  });

  it('flush liest eine letzte Zeile ohne Zeilenumbruch', () => {
    const p = createSseParser();
    expect(p.push('data: {"candidates":[{"content":{"parts":[{"text":"Ende"}]}}]}')).toEqual([]);
    expect(p.flush()).toEqual(['Ende']);
  });

  it('ignoriert Leerzeilen, [DONE] und kaputtes JSON still', () => {
    const p = createSseParser();
    expect(p.push('\r\n' + 'data: [DONE]\n' + 'data: {kaputt\n' + event('ok'))).toEqual(['ok']);
  });

  it('verkraftet CRLF-Zeilenenden', () => {
    const p = createSseParser();
    expect(p.push(event('a').replace('\n', '\r\n'))).toEqual(['a']);
  });
});

describe('describeError', () => {
  it('übersetzt die wichtigsten Statuscodes', () => {
    expect(describeError(403)).toContain('Schlüssel');
    expect(describeError(429)).toContain('Kontingent');
    expect(describeError(503)).toContain('überlastet');
  });
});

describe('HTTP 400 ist kein Anmelde-Fehler', () => {
  const koerper = (o: unknown) => JSON.stringify({ error: o });

  it('liest Googles Fehler-Körper', () => {
    const g = parseGeminiFehler(
      koerper({ code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] }),
    );
    expect(g.reason).toBe('API_KEY_INVALID');
    expect(g.status).toBe('INVALID_ARGUMENT');
    expect(g.message).toContain('API key not valid');
  });

  it('bleibt bei Unsinn im Körper einfach leer', () => {
    expect(parseGeminiFehler('')).toEqual({});
    expect(parseGeminiFehler('<html>502</html>')).toEqual({});
    expect(parseGeminiFehler('{"nichts":1}')).toEqual({});
  });

  it('nennt den Schlüssel NUR, wenn Google ihn wirklich meint', () => {
    expect(istSchluesselFehler(401)).toBe(true);
    expect(istSchluesselFehler(403)).toBe(true);
    expect(istSchluesselFehler(400, { reason: 'API_KEY_INVALID' })).toBe(true);
    expect(istSchluesselFehler(400, { status: 'PERMISSION_DENIED' })).toBe(true);
    expect(istSchluesselFehler(400, { message: 'API key not valid' })).toBe(true);
    // Ein Formfehler der ANFRAGE — genau der Fall, der bis v1.67 als
    // „dein Schlüssel wurde abgelehnt" gemeldet wurde.
    expect(istSchluesselFehler(400, { status: 'INVALID_ARGUMENT', message: 'Unknown name "enddatum" at ...' })).toBe(false);
    expect(istSchluesselFehler(400)).toBe(false);
    expect(istSchluesselFehler(429)).toBe(false);
  });

  it('sagt bei einem Formfehler, dass es NICHT an der Einrichtung liegt', () => {
    const m = describeError(400, { status: 'INVALID_ARGUMENT', message: 'Invalid JSON payload received.' });
    expect(m).toContain('Gemini hat die Anfrage abgelehnt');
    expect(m).toContain('Invalid JSON payload received.');
    // ⚠️ Das Wort darf NICHT vorkommen: `betrifftSchluessel` böte sonst den
    // Weg zum Portal an — ein falscher Rat.
    expect(m).not.toContain('Schlüssel');
  });

  it('kürzt eine ausufernde Google-Meldung, ohne sie zu verfälschen', () => {
    const lang = 'x'.repeat(400);
    const m = describeError(400, { message: lang });
    // Der zitierte Teil ist gedeckelt (160), der Rahmensatz bleibt ganz.
    const zitat = m.slice(m.indexOf('(') + 1, m.indexOf(')'));
    expect(zitat.length).toBeLessThanOrEqual(160);
    expect(zitat.endsWith('…')).toBe(true);
    expect(m).toContain('Gemini hat die Anfrage abgelehnt');
  });

  it('meldet den abgelehnten Schlüssel weiterhin klar', () => {
    expect(describeError(400, { reason: 'API_KEY_INVALID' })).toContain('Schlüssel wurde abgelehnt');
    expect(describeError(403)).toContain('Schlüssel wurde abgelehnt');
  });
});

const [A, B, C] = MODEL_CHAIN;
const frage = (over: Partial<Anfrage> = {}): Anfrage => ({ body: { contents: [{ role: 'user', parts: [{ text: 'Hallo' }] }], generationConfig: {} }, denken: 'low', ...over });
const nurTag = { details: [{ '@type': 'x', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] };

beforeEach(() => {
  vergissModelle();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

/** Läuft die Frage durch, egal wie viel Zeit sie braucht — und sagt, wie viel. */
async function durch<T>(p: Promise<T>): Promise<{ wert?: T; fehler?: Error; ms: number }> {
  const start = Date.now();
  let out: { wert?: T; fehler?: Error; ms: number } | null = null;
  p.then((wert) => (out = { wert, ms: Date.now() - start }), (fehler: Error) => (out = { fehler, ms: Date.now() - start }));
  for (let i = 0; i < 2000 && !out; i += 1) await jest.advanceTimersByTimeAsync(100);
  if (!out) throw new Error('nie fertig');
  return out;
}

describe('Modellwahl', () => {
  it('nimmt das schnellste gute Modell zuerst und den Schlüssel in den Kopf, nie in die Adresse', async () => {
    const an = google({ [A]: [{ teile: [text('Hallo '), text('Welt')] }] });
    const stuecke: string[] = [];
    const { wert } = await durch(fragModell('GEHEIM', frage(), { onDelta: (d) => stuecke.push(d) }));
    expect(wert).toMatchObject({ text: 'Hallo Welt', modell: A, unvollstaendig: false });
    expect(stuecke).toEqual(['Hallo ', 'Welt']);
    expect(an).toHaveLength(1);
    expect(an[0].kopf['x-goog-api-key']).toBe('GEHEIM');
    expect(an[0].url).not.toContain('GEHEIM');
  });

  it('weicht bei Überlast SOFORT aus, statt zu warten', async () => {
    const an = google({ [A]: [{ status: 503 }], [B]: [{ teile: [text('da')] }] });
    const { wert, ms } = await durch(fragModell('k', frage()));
    expect(wert?.modell).toBe(B);
    expect(ms).toBeLessThan(500);
    expect(an.map((a) => a.modell)).toEqual([A, B]);
  });

  it('schweigt eins, läuft das nächste nebenher — und das langsame wird abgebrochen', async () => {
    const an = google({ [A]: ['schweigt'], [B]: [{ teile: [text('da')] }] });
    const { wert, ms } = await durch(fragModell('k', frage()));
    expect(wert?.modell).toBe(B);
    expect(ms).toBeGreaterThanOrEqual(8_000);
    expect(ms).toBeLessThan(9_000);
    expect(an[0].abgebrochen).toBe(true);
  });

  it('lässt ein langsames erstes Modell trotzdem gewinnen, wenn es vor dem zweiten spricht', async () => {
    const an = google({ [A]: [{ teile: [text('erstes')], nachMs: 9_000 }], [B]: [{ teile: [text('zweites')], nachMs: 5_000 }] });
    const { wert } = await durch(fragModell('k', frage()));
    expect(wert?.text).toBe('erstes');
    expect(an[1].abgebrochen).toBe(true);
  });

  it('fragt nie mehr als zwei Modelle gleichzeitig', async () => {
    const an = google({}, 'schweigt');
    void fragModell('k', frage()).catch(() => {});
    await jest.advanceTimersByTimeAsync(35_000);
    expect(an.filter((a) => !a.abgebrochen).length).toBeLessThanOrEqual(2);
  });

  it('merkt sich zurückgezogene Modelle, statt jedes Mal anzuklopfen', async () => {
    const an = google({ [A]: [{ status: 404 }], [B]: [{ teile: [text('1')] }, { teile: [text('2')] }] });
    await durch(fragModell('k', frage()));
    await durch(fragModell('k', frage()));
    expect(an.map((a) => a.modell)).toEqual([A, B, B]);
  });

  it('ein neuer Schlüssel fängt von vorn an', async () => {
    const an = google({ [A]: [{ status: 404 }, { teile: [text('2')] }], [B]: [{ teile: [text('1')] }] });
    await durch(fragModell('alt', frage()));
    await durch(fragModell('neu', frage()));
    expect(an.map((a) => a.modell)).toEqual([A, B, A]);
  });

  it('die kleinen Modelle sind nur Rückfall — außer für den Chat-Titel', async () => {
    const plan = () => ({ [LITE_CHAIN[0]]: [{ teile: [text('klein')] }] });
    const an = google(plan());
    expect((await durch(fragModell('k', frage()))).wert?.text).toBe('klein');
    expect(an.map((a) => a.modell)).toEqual([...MODEL_CHAIN, LITE_CHAIN[0]]);
    const titel = google(plan());
    await durch(fragModell('k', frage(), { nurKlein: true }));
    expect(titel.map((a) => a.modell)).toEqual([LITE_CHAIN[0]]);
  });

  it('gibt es keinen der Namen mehr, fragt es Google nach neuen', async () => {
    const an = google({ 'gemini-5-flash': [{ teile: [text('neu')] }] }, { status: 404 });
    const echt = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, text: async () => JSON.stringify({ models: [{ name: 'models/gemini-5-flash', supportedGenerationMethods: ['generateContent'] }] }) })) as unknown as typeof fetch;
    const { wert } = await durch(fragModell('k', frage()));
    globalThis.fetch = echt;
    expect(wert?.text).toBe('neu');
    expect(an.at(-1)?.modell).toBe('gemini-5-flash');
  });
});

describe('Kontingent', () => {
  it('ein leeres Kontingent gilt je Modell — das nächste antwortet, und zurück geht es erst später', async () => {
    const an = google({ [A]: [{ status: 429, fehler: nurTag }], [B]: [{ teile: [text('1')] }, { teile: [text('2')] }] });
    await durch(fragModell('k', frage()));
    await durch(fragModell('k', frage()));
    expect(an.map((a) => a.modell)).toEqual([A, B, B]);
  });

  it('sind alle für heute leer, sagt es das gleich und klopft nicht weiter an', async () => {
    const an = google({}, { status: 429, fehler: nurTag });
    const { fehler, ms } = await durch(fragModell('k', frage()));
    expect(fehler?.message).toContain('Tages-Kontingent');
    expect(ms).toBeLessThan(2_000);
    const bisher = an.length;
    expect((await durch(fragModell('k', frage()))).fehler?.message).toContain('Tages-Kontingent');
    expect(an).toHaveLength(bisher);
  });

  it('ein kurzes Minutenlimit wird abgewartet', async () => {
    const kurz = { status: 429, fehler: { details: [{ retryDelay: '5s' }] } } as const;
    const plan = Object.fromEntries([...MODEL_CHAIN, ...LITE_CHAIN].map((m) => [m, [kurz, { teile: [text('jetzt')] }]]));
    google(plan as Parameters<typeof google>[0]);
    const { wert, ms } = await durch(fragModell('k', frage()));
    expect(wert?.text).toBe('jetzt');
    expect(ms).toBeGreaterThanOrEqual(5_000);
    expect(ms).toBeLessThan(8_000);
  });

  it('unterscheidet Tag und Minute in der Meldung', () => {
    expect(describeError(429, parseGeminiFehler(JSON.stringify({ error: nurTag })))).toContain('Tages-Kontingent');
    expect(describeError(429)).toContain('In einer Minute');
    expect(parseGeminiFehler(JSON.stringify({ error: { details: [{ retryDelay: '37.2s' }] } })).warteMs).toBe(37_200);
  });
});

describe('Abgerissene und leere Antworten', () => {
  it('reißt eine Antwort mitten im Satz ab, wird neu gefragt und das Halbe verworfen', async () => {
    google({ [A]: [{ teile: [text('Am Mon')], ende: null }], [B]: [{ teile: [text('Am Montag ist frei.')] }] });
    let gezeigt = '';
    const { wert } = await durch(fragModell('k', frage(), { onDelta: (d) => (gezeigt += d), onNeu: () => (gezeigt = '') }));
    expect(wert).toMatchObject({ text: 'Am Montag ist frei.', unvollstaendig: false });
    expect(gezeigt).toBe('Am Montag ist frei.');
  });

  it('reißt sie immer ab, bleibt der längste Anfang — als unvollständig markiert', async () => {
    google({}, { teile: [text('Am Mon')], ende: null });
    const { wert } = await durch(fragModell('k', frage()));
    expect(wert).toMatchObject({ text: 'Am Mon', unvollstaendig: true });
  });

  it('wartet nach dem Schlusszeichen nicht auf das Zufallen der Leitung', async () => {
    google({ [A]: [{ teile: [text('Fertig.')], offen: true }] });
    expect((await durch(fragModell('k', frage()))).ms).toBeLessThan(300);
  });

  it('ein kaputter Funktionsaufruf zählt nicht als Antwort', async () => {
    google({ [A]: [{ teile: [text('')], ende: 'MALFORMED_FUNCTION_CALL' }], [B]: [{ teile: [ruf('vorschlagen', { notizen: ['x'] })] }] });
    const { wert } = await durch(fragModell('k', frage()));
    expect(wert?.calls).toEqual([{ id: 'id-vorschlagen', name: 'vorschlagen', args: { notizen: ['x'] } }]);
  });

  it('eine verweigerte Antwort sagt das und versucht es nicht sechsmal', async () => {
    const an = google({}, { teile: [], ende: 'SAFETY' });
    const { fehler } = await durch(fragModell('k', frage()));
    expect(fehler?.message).toContain('keine Antwort gegeben');
    expect(an).toHaveLength(1);
  });

  it('Gedanken gehören nicht in die Antwort, die Signaturen aber in die nächste Runde', async () => {
    const teil = ruf('notiz_lesen', { titel: 'x' }, { thoughtSignature: 'SIG' });
    google({ [A]: [{ teile: [{ text: 'grübel', thought: true }, text('Moment'), teil] }] });
    const { wert } = await durch(fragModell('k', frage()));
    expect(wert?.text).toBe('Moment');
    expect(wert?.parts).toEqual([text('Moment'), teil]);
  });
});

describe('Fehler, bei denen kein anderes Modell hilft', () => {
  it('ein falscher Schlüssel endet sofort', async () => {
    const an = google({}, { status: 400, fehler: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } });
    const { fehler } = await durch(fragModell('k', frage()));
    expect(fehler?.message).toContain('Schlüssel wurde abgelehnt');
    expect(an).toHaveLength(1);
  });

  it('ohne Netz: kurze Versuche, dann eine klare Meldung', async () => {
    const an = google({}, 'offline');
    const { fehler, ms } = await durch(fragModell('k', frage()));
    expect(fehler?.message).toContain('Keine Verbindung');
    expect(ms).toBeLessThan(6_000);
    expect(an.length).toBeLessThanOrEqual(3);
  });

  it('ein Netz-Wackler heilt sich selbst', async () => {
    google({ [A]: ['offline', { teile: [text('wieder da')] }] });
    expect((await durch(fragModell('k', frage()))).wert?.text).toBe('wieder da');
  });

  it('gibt nach gut einer Minute auf, wenn alle schweigen', async () => {
    google({}, 'schweigt');
    const { fehler, ms } = await durch(fragModell('k', frage()));
    expect(fehler?.message).toContain('Zeitüberschreitung');
    expect(ms).toBeLessThan(80_000);
  });

  it('Anhalten wirkt sofort und ist kein Fehler', async () => {
    const an = google({}, 'schweigt');
    const stop = new AbortController();
    const p = durch(fragModell('k', frage(), { signal: stop.signal }));
    await jest.advanceTimersByTimeAsync(500);
    stop.abort();
    const { fehler, ms } = await p;
    expect(fehler).toBeInstanceOf(Abgebrochen);
    expect(ms).toBeLessThan(700);
    expect(an.every((a) => a.abgebrochen)).toBe(true);
  });
});

describe('Feinsteuerung je Modell', () => {
  it('„minimal“ nur, wo es das Modell kennt', () => {
    expect(denkstufeFuer('gemini-helium', 'minimal')).toBe('minimal');
    expect(denkstufeFuer('gemini-3.8-flash', 'minimal')).toBe('low');
    expect(denkstufeFuer('gemini-3.5-flash-lite', 'minimal')).toBe('minimal');
    expect(denkstufeFuer('gemini-3.8-flash', 'medium')).toBe('medium');
  });

  it('nach einem Formfehler fragt es stufenweise schlichter — und merkt sich, was ging', async () => {
    const form = { status: 400, fehler: { status: 'INVALID_ARGUMENT', message: 'Unknown name "thinkingLevel"' } } as const;
    const an = google({ [A]: [form, { teile: [text('1')] }, { teile: [text('2')] }] });
    const { wert } = await durch(fragModell('k', frage()));
    expect(wert?.modell).toBe(A);
    await durch(fragModell('k', frage()));
    const denken = an.map((a) => (a.body.generationConfig as Record<string, unknown>).thinkingConfig);
    expect(denken).toEqual([{ thinkingLevel: 'low' }, undefined, undefined]);
  });

  it('die letzte Stufe kommt ohne Werkzeuge aus und bittet um den Block', () => {
    const body = { contents: [], systemInstruction: { parts: [{ text: 'Regeln' }] }, tools: [{}], toolConfig: {}, generationConfig: { responseJsonSchema: {}, maxOutputTokens: 5 } };
    expect(zuschneiden(body, A, 'low', 2)).toMatchObject({ tools: [{}], generationConfig: { maxOutputTokens: 5 } });
    const schlicht = zuschneiden(body, A, 'low', 3);
    expect(schlicht.tools).toBeUndefined();
    expect(schlicht.toolConfig).toBeUndefined();
    expect(schlicht.generationConfig).toEqual({ maxOutputTokens: 5 });
    expect(JSON.stringify(schlicht.systemInstruction)).toContain('stoa-aktionen');
  });
});

describe('pickModelsFromList', () => {
  const list = (names: string[], methods: string[] = ['generateContent']) => ({ models: names.map((n) => ({ name: `models/${n}`, supportedGenerationMethods: methods })) });

  it('das Neueste zuerst, Lite dahinter, Spezialmodelle gar nicht', () => {
    expect(
      pickModelsFromList(list(['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-embedding-001', 'gemini-3.8-flash', 'gemini-helium', 'gemini-3.8-flash-image', 'gemini-4-flash-preview', 'gemini-4-pro'])),
    ).toEqual(['gemini-helium', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  });

  it('nimmt notfalls ein anderes und bleibt bei Unsinn ruhig', () => {
    expect(pickModelsFromList(list(['gemini-4-pro']))).toEqual(['gemini-4-pro']);
    expect(pickModelsFromList(list(['gemini-3.6-flash'], ['embedContent']))).toEqual([]);
    for (const x of [null, {}, { models: 'quatsch' }]) expect(pickModelsFromList(x)).toEqual([]);
  });

  it('alle eingetragenen Namen sind verschieden — die Kette hat keinen Leerlauf', () => {
    expect(new Set([...MODEL_CHAIN, ...LITE_CHAIN]).size).toBe(MODEL_CHAIN.length + LITE_CHAIN.length);
    expect(C).toBeTruthy();
    expect(extractCalls(null)).toEqual([]);
  });
});
