// assistantRun.test.ts — der Lauf-Store. Wichtig ist hier nicht die Buchhaltung,
// sondern dass ein Lauf das Verlassen des Bildschirms überlebt und dass ein
// abgeräumter Lauf nicht wieder auflebt.
import { anyRunning, labelsOfRunning, RUN_BRAINDUMP, runKeyForChat, starteLauf, useAssistantRuns } from './assistantRun';
import { Abgebrochen } from './gemini';

const store = () => useAssistantRuns.getState();

beforeEach(() => useAssistantRuns.setState({ runs: {} }));

describe('assistantRun', () => {
  it('hält einen laufenden Vorgang, unabhängig von jedem Bildschirm', () => {
    store().begin(RUN_BRAINDUMP, 'Braindump');
    store().delta(RUN_BRAINDUMP, 'Ich sor');
    store().delta(RUN_BRAINDUMP, 'tiere…');
    const run = store().runs[RUN_BRAINDUMP];
    expect(run.status).toBe('running');
    expect(run.stream).toBe('Ich sortiere…');
    expect(anyRunning(store().runs)).toBe(true);
    expect(labelsOfRunning(store().runs)).toEqual(['Braindump']);
  });

  it('legt das Ergebnis ab und beendet den Lauf', () => {
    store().begin(RUN_BRAINDUMP, 'Braindump');
    store().finish(RUN_BRAINDUMP, { clean: 'Sortiert.', actions: null });
    const run = store().runs[RUN_BRAINDUMP];
    expect(run.status).toBe('done');
    expect(run.clean).toBe('Sortiert.');
    // Der Zwischenstand wird beim Abschluss weggeräumt — er hat seinen Zweck erfüllt.
    expect(run.stream).toBe('');
    expect(anyRunning(store().runs)).toBe(false);
  });

  it('ein abgeräumter Lauf lebt durch ein spätes Delta NICHT wieder auf', () => {
    store().begin(RUN_BRAINDUMP, 'Braindump');
    store().clear(RUN_BRAINDUMP);
    store().delta(RUN_BRAINDUMP, 'zu spät');
    expect(store().runs[RUN_BRAINDUMP]).toBeUndefined();
  });

  it('ein fertiger Lauf nimmt keine Deltas mehr an', () => {
    store().begin(RUN_BRAINDUMP, 'Braindump');
    store().finish(RUN_BRAINDUMP, { clean: 'fertig', actions: null });
    store().delta(RUN_BRAINDUMP, 'noch was');
    expect(store().runs[RUN_BRAINDUMP].stream).toBe('');
    expect(store().runs[RUN_BRAINDUMP].clean).toBe('fertig');
  });

  it('mehrere Läufe stören sich nicht — jeder Chat hat seinen eigenen', () => {
    store().begin(RUN_BRAINDUMP, 'Braindump');
    store().begin(runKeyForChat('c1'), 'Rom-Reise');
    store().begin(runKeyForChat('c2'), 'Umzug');
    store().fail(runKeyForChat('c1'), 'Keine Verbindung');
    expect(labelsOfRunning(store().runs).sort()).toEqual(['Braindump', 'Umzug']);
    expect(store().runs[runKeyForChat('c1')].error).toBe('Keine Verbindung');
  });
});

describe('Die Eingabe gehört in den Lauf', () => {
  it('begin merkt sich den Wurf, damit er das Verlassen überlebt', () => {
    useAssistantRuns.getState().clear('t');
    useAssistantRuns.getState().begin('t', 'Braindump', 'Milch kaufen, Zahnarzt');
    expect(useAssistantRuns.getState().runs['t'].input).toBe('Milch kaufen, Zahnarzt');
    // Auch nach dem Scheitern steht sie noch da — sonst ist der Text verloren.
    useAssistantRuns.getState().fail('t', 'ging nicht');
    expect(useAssistantRuns.getState().runs['t'].input).toBe('Milch kaufen, Zahnarzt');
    useAssistantRuns.getState().clear('t');
  });

  it('ohne Eingabe bleibt sie leer statt undefined', () => {
    useAssistantRuns.getState().begin('t2', 'Verwalter');
    expect(useAssistantRuns.getState().runs['t2'].input).toBe('');
    useAssistantRuns.getState().clear('t2');
  });
});

describe('starteLauf — was zurückkommt, gehört zu GENAU dieser Anfrage', () => {
  const erg = (clean: string) => ({ clean, actions: null });

  it('eine überholte Anfrage wird abgebrochen und schreibt nichts mehr', () => {
    const alt = starteLauf(RUN_BRAINDUMP, 'Braindump', 'eins');
    const neu = starteLauf(RUN_BRAINDUMP, 'Braindump', 'zwei');
    expect(alt.signal.aborted).toBe(true);
    alt.delta('alt');
    alt.finish(erg('alte Antwort'));
    alt.fail(new Error('alter Fehler'));
    expect(store().runs[RUN_BRAINDUMP]).toMatchObject({ input: 'zwei', status: 'running', stream: '' });
    neu.finish(erg('neue Antwort'));
    expect(store().runs[RUN_BRAINDUMP].clean).toBe('neue Antwort');
  });

  it('wegräumen hält an — und nichts taucht später wieder auf', () => {
    const lauf = starteLauf(RUN_BRAINDUMP, 'Braindump');
    store().clear(RUN_BRAINDUMP);
    expect(lauf.signal.aborted).toBe(true);
    expect(lauf.gilt()).toBe(false);
    lauf.finish(erg('zu spät'));
    lauf.fail(new Abgebrochen());
    expect(store().runs[RUN_BRAINDUMP]).toBeUndefined();
  });

  it('ein Neubeginn der Antwort leert, was schon dastand', () => {
    const lauf = starteLauf(RUN_BRAINDUMP, 'Braindump');
    lauf.delta('Am Mon');
    lauf.neu();
    lauf.delta('Am Montag');
    expect(store().runs[RUN_BRAINDUMP].stream).toBe('Am Montag');
  });

  it('ein Fehler wird gemeldet, ein Lauf in einem anderen Fach bleibt unberührt', () => {
    const chat = starteLauf(runKeyForChat('c1'), 'Chat');
    const lauf = starteLauf(RUN_BRAINDUMP, 'Braindump');
    lauf.fail(new Error('Keine Verbindung'));
    expect(store().runs[RUN_BRAINDUMP]).toMatchObject({ status: 'error', error: 'Keine Verbindung' });
    expect(chat.gilt()).toBe(true);
  });
});
