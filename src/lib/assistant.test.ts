// assistant.test.ts — Prompt-Bau, Antwort-Extraktion, Fehlertexte.
import { nurGewaehlte, vorschlagZeilen } from '@/lib/vorschlagZeilen';
import type { Buchung, ChatMessage, Person, Task } from '@/data/types';
import { KATEGORIEN_VORGABE } from '@/lib/haushalt';

import {
  actionDueDate, askAssistant, ASSISTANT_TOOLS, type AssistantImage, buildAppContext, buildEventContext, buildRequestBody,
  buildTaskContext, describeAenderung, describeExtras, describeSchritte, erfasse, extractActions, hasCapturableActions, IMAGE_LIMIT, leseDatum, leseVorschlag,
  leseZeit, MAX_TOOL_ROUNDS, MEMORY_LIMIT, mitAktionen, mitlesen, ortZusatz, promptChips, pruefeVorschlag, resolveListId, resolveTaskHandle, runAssistantTool,
  sanitizeChatTitle, SCHRITTE_LIMIT, subtasksFromSchritte, systemPrompt, taskHandle, terminDatum, terminUnter, type ToolData, vorschlagen, zeitangabe,
  kuendigtAn,
} from './assistant';
import { notizKuerzel, nurErinnerung, terminKuerzel } from './aenderungen';
import { MODEL_CHAIN, setzeFetch, vergissModelle } from './gemini';
import { google, ruf, text } from './geminiAttrappe';
import { nurAbgewaehlte } from './vorschlagZeilen';

const SYSTEM_PROMPT = systemPrompt('voll');
/** Alles, was zu den Feldern mitgeht: was ein Feld bedeutet, steht im Schema. */
const FELDER = (mode: 'voll' | 'erfassen') => JSON.stringify(buildRequestBody({ messages: [], context: null, mode }));

const msg = (role: 'user' | 'assistant', content: string, at: string): ChatMessage => ({
  id: `m-${at}`, chatId: 'c1', role, content, createdAt: at,
});

describe('buildRequestBody', () => {
  const now = new Date(2026, 6, 20, 21, 5);
  const systemVon = (b: ReturnType<typeof buildRequestBody>) => (b.systemInstruction as { parts: { text: string }[] }).parts[0].text;

  it('Regeln vorn, Stand der App bei der letzten Nachricht — so bleibt der Anfang gleich', () => {
    const fuer = (frage: string, uhr: Date) =>
      buildRequestBody({ messages: [msg('user', 'Hallo', '1'), msg('assistant', 'Hi!', '2'), msg('user', frage, '3')], context: 'Termin: Rom-Reise', now: uhr });
    const a = fuer('Und jetzt?', now);
    const b = fuer('Und dann?', new Date(2026, 6, 21, 8, 0));
    expect(a.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(systemVon(a)).toBe(systemVon(b));
    expect(a.contents.slice(0, 2)).toEqual(b.contents.slice(0, 2));
    expect(systemVon(a)).not.toContain('Rom-Reise');
    expect(a.contents[2].parts[0].text).toContain('Termin: Rom-Reise');
    expect(a.contents[2].parts.at(-1)).toEqual({ text: 'Und jetzt?' });
  });

  it('kappt den Verlauf und beginnt nie mit einer Antwort', () => {
    const viele = Array.from({ length: 41 }, (_, i) => msg(i % 2 ? 'assistant' : 'user', `n${i}`, String(i)));
    const { contents } = buildRequestBody({ messages: viele, context: null });
    expect(contents.length).toBeLessThanOrEqual(24);
    expect(contents[0].role).toBe('user');
    expect(contents.at(-1)?.parts.at(-1)).toEqual({ text: 'n40' });
  });

  it('Datum, Uhrzeit und zwei Wochen Kalender — gerechnet wird nicht im Kopf', () => {
    const z = zeitangabe(now);
    expect(z).toContain('Montag, 20. Juli 2026');
    expect(z).toContain('21:05 Uhr');
    expect(z).toContain('Mo 2026-07-20 (heute), Di 2026-07-21 (morgen)');
    expect(z).toContain('Mo 2026-08-03');
    expect(z).toContain('Sa 2026-08-15 Mariä Himmelfahrt');
    expect(zeitangabe(new Date(2026, 11, 24, 9, 0))).toContain('Fr 2026-12-25 (morgen) (Feiertag: Christtag)');
  });

  it('eine frühere Karte geht als Hinweis mit, nicht als Block, den das Modell nachschriebe', () => {
    const block = 'Mache ich.\n\n```stoa-aktionen\n{"aufgaben":[{"titel":"Reifen","datum":"2026-07-22"}]}\n```';
    const fuer = (ja: boolean) =>
      buildRequestBody({ messages: [msg('user', 'Reifen am Mittwoch', '1'), msg('assistant', block, '2'), msg('user', 'danke', '3')], context: null, uebernommen: () => ja });
    expect(fuer(true).contents[1].parts).toEqual([{ text: 'Mache ich.' }]);
    expect(JSON.stringify(fuer(true))).not.toContain('```stoa-aktionen\\n');
    expect(fuer(true).contents[2].parts[1].text).toBe('[Deine Karte dazu: Aufgabe „Reifen“ (2026-07-22). Der Nutzer hat sie übernommen.]');
    expect(fuer(false).contents[2].parts[1].text).toContain('Noch nicht übernommen');
  });

  it('was abgewählt wurde, steht dabei — sonst hielte das Modell es für angelegt', () => {
    const block = 'Mache ich.\n\n```stoa-aktionen\n{"aufgaben":[{"titel":"Reifen"},{"titel":"Öl"}]}\n```';
    const koerper = buildRequestBody({
      messages: [msg('user', 'Auto', '1'), msg('assistant', block, '2'), msg('user', 'danke', '3')],
      context: null,
      uebernommen: () => true,
      abgewaehlt: (_, a) => nurAbgewaehlte(a, ['a1']),
    });
    expect(koerper.contents[2].parts[1].text).toBe('[Deine Karte dazu: Aufgabe „Reifen“; Aufgabe „Öl“. Der Nutzer hat sie übernommen, aber ohne: Aufgabe „Öl“. Das wollte er nicht.]');
  });

  it('der Merkzettel steht bei den Regeln, gedeckelt, und fehlt, wenn er leer ist', () => {
    const fuer = (memory: string | null) => systemVon(buildRequestBody({ messages: [msg('user', 'Hi', '1')], context: null, memory }));
    expect(fuer('Besorgungen in die Liste Erledigungen.')).toContain('MERKZETTEL des Nutzers');
    expect(fuer('  ')).not.toContain('MERKZETTEL');
    expect(fuer(null)).toBe(systemPrompt('voll', false));
    expect(fuer('x'.repeat(5000))).toContain('x'.repeat(MEMORY_LIMIT));
    expect(fuer('x'.repeat(5000))).not.toContain('x'.repeat(MEMORY_LIMIT + 1));
  });

  it('die Checkliste gibt es nur, wo eine Notiz offen ist', () => {
    expect(JSON.stringify(vorschlagen(false))).not.toContain('checkliste');
    expect(JSON.stringify(vorschlagen(true))).toContain('checkliste');
  });
});

describe('Schreibweisen der Modelle', () => {
  it('liest Datum und Uhrzeit großzügig, aber erfindet keine', () => {
    expect(['2026-01-05', '2026-1-5', '5.1.2026', '05.01.2026', '2026-01-05T09:00:00'].map(leseDatum)).toEqual(Array(5).fill('2026-01-05'));
    expect(['2026-02-30', '2026-13-01', '10.8.', 'morgen', null, 5].map(leseDatum)).toEqual(Array(6).fill(undefined));
    expect(['9:00', '09:00', '9 Uhr', '09:00:00', '9.00 Uhr'].map(leseZeit)).toEqual(Array(5).fill('09:00'));
    expect(['24:00', '9:75', 'früh', null].map(leseZeit)).toEqual(Array(4).fill(undefined));
  });

  it('nimmt auch einen als „json“ beschrifteten Block — aber nur mit Vorschlägen darin', () => {
    expect(extractActions('Gut.\n```json\n{"aufgaben":[{"titel":"Milch"}]}\n```')).toMatchObject({ clean: 'Gut.', actions: { aufgaben: [{ titel: 'Milch' }] } });
    const beispiel = 'So sieht es aus:\n```json\n{"name":"Anna"}\n```';
    expect(extractActions(beispiel)).toEqual({ clean: beispiel, actions: null });
  });

  it('verzeiht Kommas zu viel und ein leeres Feld neben vollen', () => {
    expect(extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"Milch",},null,],"termine":null}\n```').actions?.aufgaben).toHaveLength(1);
  });

  it('Speichern und Lesen sind umkehrbar, auch mit Backticks im Titel', () => {
    const a = leseVorschlag({ aufgaben: [{ titel: 'Befehl ```rm``` prüfen' }], notizen: ['Zeile 1\nZeile 2'] })!;
    const zurueck = extractActions(mitAktionen('Bitte.', a));
    expect(zurueck.clean).toBe('Bitte.');
    expect(zurueck.actions?.aufgaben[0].titel).toBe('Befehl ```rm``` prüfen');
    expect(zurueck.actions?.notizen).toEqual([{ text: 'Zeile 1\nZeile 2' }]);
  });
});

describe('extractActions', () => {
  it('zieht Aufgaben + Checkliste aus dem Block und säubert den Text', () => {
    const text = 'Hier die Liste:\n```stoa-aktionen\n{"aufgaben":[{"titel":"Pass","datum":"2026-08-01","zeit":"09:00"},{"titel":"Kabel"}],"checkliste":["Milch"]}\n```';
    const { clean, actions } = extractActions(text);
    expect(clean).toBe('Hier die Liste:');
    expect(actions?.aufgaben).toEqual([
      { titel: 'Pass', datum: '2026-08-01', zeit: '09:00' },
      { titel: 'Kabel', datum: undefined, zeit: undefined },
    ]);
    expect(actions?.checkliste).toEqual(['Milch']);
  });
  it('zieht Termine (mit/ohne Uhrzeit) und verwirft solche ohne gültiges Datum', () => {
    const text =
      '```stoa-aktionen\n{"termine":[{"titel":"Zahnarzt","datum":"2026-08-03","start":"10:00","ende":"11:00"},{"titel":"Geburtstag","datum":"2026-08-05"},{"titel":"Ohne Datum"}]}\n```';
    const { actions } = extractActions(text);
    expect(actions?.termine).toEqual([
      { titel: 'Zahnarzt', datum: '2026-08-03', start: '10:00', ende: '11:00' },
      { titel: 'Geburtstag', datum: '2026-08-05', start: undefined, ende: undefined },
    ]);
  });
  it('liest den Ort eines Termins mit — und lässt ihn weg, wenn keiner da ist', () => {
    const text =
      '```stoa-aktionen\n{"termine":[{"titel":"Zahnarzt","datum":"2026-08-03","start":"10:00","ort":"Bahnhofstraße 4"},' +
      '{"titel":"Kino","datum":"2026-08-04"},{"titel":"Leer","datum":"2026-08-05","ort":"   "}]}\n```';
    const { actions } = extractActions(text);
    expect(actions?.termine[0].ort).toBe('Bahnhofstraße 4');
    expect(actions?.termine[1].ort).toBeUndefined();
    // Nur Leerzeichen ist kein Ort — sonst stünde ein leerer Punkt in der Zeile.
    expect(actions?.termine[2].ort).toBeUndefined();
  });

  it('nimmt einen Ort, der kein Ort im engen Sinn ist — „Zoom" zählt auch', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"termine":[{"titel":"Standup","datum":"2026-08-03","start":"09:00","ort":"Zoom"}]}\n```',
    );
    expect(actions?.termine[0].ort).toBe('Zoom');
  });

  it('liest die vorgeschlagene Liste an einer Aufgabe mit', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"Reifen","liste":"Auto"},{"titel":"Ohne"}]}\n```');
    expect(actions?.aufgaben[0].liste).toBe('Auto');
    expect(actions?.aufgaben[1].liste).toBeUndefined();
  });
  it('verkraftet echte Zeilenumbrüche in JSON-Strings (Modell-Marotte)', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"notizen":["Idee\nZweite Zeile"]}\n```');
    expect(actions?.notizen).toEqual([{ text: 'Idee\nZweite Zeile' }]);
  });
  it('liest Notizen (Braindump) aus dem Block', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"notizen":["Geschenkidee\\nBuch für Anna"]}\n```');
    expect(actions?.notizen).toEqual([{ text: 'Geschenkidee\nBuch für Anna' }]);
    expect(actions?.aufgaben).toEqual([]);
  });
  it('ohne Block / bei kaputtem JSON: nur Text, keine Aktionen', () => {
    expect(extractActions('Nur Text').actions).toBeNull();
    const broken = extractActions('X\n```stoa-aktionen\n{kaputt\n```');
    expect(broken.actions).toBeNull();
    expect(broken.clean).toBe('X');
  });
  it('ungültige Datums-/Zeitformate werden verworfen', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"A","datum":"morgen","zeit":"früh"}]}\n```');
    expect(actions?.aufgaben[0]).toMatchObject({ titel: 'A', datum: undefined, zeit: undefined });
  });
});

describe('buildAppContext', () => {
  const task = (title: string, over: Partial<import('@/data/types').Task> = {}): import('@/data/types').Task => ({
    id: title, listId: 'default', title, note: null, dueDate: null, dueTime: null, rrule: null,
    flagged: false, eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z', sort: 0, ...over,
  });
  const list = (id: string, name: string, goal: string | null = null, deadline: string | null = null): import('@/data/types').List => ({
    id, name, icon: 'inbox', color: '#2B5FA6', goal, deadline, sort: 0, createdAt: '2026-07-01T08:00:00.000Z',
  });
  const note = (body: string, deletedAt: string | null = null): import('@/data/types').Note => ({
    id: body, body, taskId: null, eventId: null, pinned: false, deletedAt,
    createdAt: '2026-07-01T08:00:00.000Z', updatedAt: '2026-07-01T08:00:00.000Z',
  });

  const ev = (title: string, start: Date, end: Date, o: { allDay?: boolean; location?: string | null } = {}) => ({
    title,
    start,
    end,
    allDay: o.allDay ?? false,
    location: o.location ?? null,
  });

  it('fasst Termine, Aufgaben, Projekte und Notiz-Titel kompakt zusammen', () => {
    const ctx = buildAppContext({
      events: [ev('Zahnarzt', new Date(2026, 6, 21, 14, 30), new Date(2026, 6, 21, 15, 30))],
      tasks: [
        task('Steuer', { dueDate: '2026-07-22', dueTime: '18:00' }),
        task('Keller', { dueDate: '2026-07-10' }),
        task('Erledigt', { completedAt: '2026-07-19T10:00:00.000Z' }),
      ],
      lists: [list('default', 'Erinnerungen'), list('p1', 'Umzug', 'Bis Ende Juli', '2026-07-31')],
      notes: [note('Packliste Rom\n- [ ] Pass'), note('Gelöschte Notiz', '2026-07-01T00:00:00.000Z')],
      today: '2026-07-20',
    });
    // Seit v1.69 steht auch das ENDE dabei — der Assistent soll nicht raten,
    // wie lange etwas dauert.
    expect(ctx).toContain('Di 21.7. 14:30–15:30: Zahnarzt');
    expect(ctx).toContain('Steuer · fällig Mi 2026-07-22 18:00');
    expect(ctx).toContain('Keller · fällig Fr 2026-07-10 (überfällig)');
    expect(ctx).not.toContain('Erledigt ·');
    expect(ctx).toContain('Umzug (Ziel: Bis Ende Juli · Deadline: 2026-07-31)');
    expect(ctx).toContain('„Packliste Rom“');
    expect(ctx).not.toContain('Gelöschte Notiz');
  });

  it('sagt bei leerem Bestand ausdrücklich „keine" (verhindert Halluzinationen)', () => {
    const ctx = buildAppContext({ events: [], tasks: [], lists: [], notes: [], today: '2026-07-20' });
    expect(ctx).toContain('Termine von heute bis Mo 2026-08-24:\n- keine');
    expect(ctx).toContain('Offene Aufgaben:\n- keine');
    expect(ctx).toContain('Erfinde nichts dazu');
  });

  it('kappt große Bestände (Limits)', () => {
    const many = Array.from({ length: 75 }, (_, i) => task(`Aufgabe ${i}`, { dueDate: '2026-08-01' }));
    const ctx = buildAppContext({ events: [], tasks: many, lists: [], notes: [], today: '2026-07-20' });
    // Seit v1.36.0 trägt jede Zeile ihr Handle: '- [ab12cd] Aufgabe 3 · …'
    expect((ctx.match(/- \[[^\]]+\] Aufgabe /g) ?? []).length).toBe(60);
    // Gekappt heißt: gesagt, dass es mehr gibt — sonst hält das Modell den Auszug für alles.
    expect(ctx).toContain('… und 15 weitere (aufgaben_suchen)');
  });
});

describe('extractActions — Personen am Termin', () => {
  it('liest die Namen und wirft Dubletten und Leeres weg', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"termine":[{"titel":"Abendessen","datum":"2026-08-05","personen":["Anna"," anna ","","Papa"]}]}\n```',
    );
    expect(actions?.termine[0].personen).toEqual(['Anna', 'Papa']);
  });

  it('nimmt auch einen einzelnen String an — Modelle liefern beides', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"termine":[{"titel":"Abendessen","datum":"2026-08-05","personen":"Anna"}]}\n```',
    );
    expect(actions?.termine[0].personen).toEqual(['Anna']);
  });

  it('ohne Namen bleibt das Feld leer statt zu einer leeren Liste zu werden', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"termine":[{"titel":"X","datum":"2026-08-05"}]}\n```');
    expect(actions?.termine[0].personen).toBeUndefined();
  });

  it('schreibt die Personen auf die Bestätigungskarte', () => {
    expect(terminUnter({ datum: '2026-08-05', start: '19:00', personen: ['Anna', 'Papa'] }, (d) => d)).toContain(
      'mit Anna, Papa',
    );
    expect(terminUnter({ datum: '2026-08-05', start: '19:00' }, (d) => d)).not.toContain('mit ');
  });
});

describe('extractActions — Warten auf und Personen', () => {
  it('liest „wartet_auf" und „person" an einer neuen Aufgabe', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"aufgaben":[{"titel":"Dach","wartet_auf":"Angebot","person":"Herr Brandt"}]}\n```',
    );
    expect(actions?.aufgaben[0].wartet_auf).toBe('Angebot');
    expect(actions?.aufgaben[0].person).toBe('Herr Brandt');
  });

  it('wirft leere Angaben weg — „wartend ohne Aussage" kommt nicht vom Modell', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"X","wartet_auf":"   ","person":""}]}\n```');
    expect(actions?.aufgaben[0].wartet_auf).toBeUndefined();
    expect(actions?.aufgaben[0].person).toBeUndefined();
  });

  it('nimmt null in einer Änderung an — es beendet das Warten bzw. löst die Person', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"aenderungen":[{"handle":"abc123","wartet_auf":null,"person":null}]}\n```',
    );
    expect(actions?.aenderungen[0].wartet_auf).toBeNull();
    expect(actions?.aenderungen[0].person).toBeNull();
  });

  it('behält eine Änderung, die NUR das Warten betrifft — sie ist kein Rauschen', () => {
    const { actions } = extractActions('```stoa-aktionen\n{"aenderungen":[{"handle":"abc123","wartet_auf":"Rückruf"}]}\n```');
    expect(actions?.aenderungen).toHaveLength(1);
    expect(actions?.aenderungen[0].wartet_auf).toBe('Rückruf');
  });

  it('schreibt beides auf die Bestätigungskarte — nichts geschieht unsichtbar', () => {
    expect(describeExtras({ wartet_auf: 'Angebot', person: 'Anna' })).toBe('wartet auf Angebot · Person: Anna');
    expect(describeAenderung({ handle: 'x', wartet_auf: null }, (d) => d)).toContain('nicht mehr warten');
    expect(describeAenderung({ handle: 'x', person: 'Anna' }, (d) => d)).toContain('Person: Anna');
  });
});

describe('buildAppContext — Warten auf und Personen', () => {
  // Eigene Attrappen: die Helfer des Nachbar-Blocks sind dort lokal.
  const task = (title: string, over: Partial<import('@/data/types').Task> = {}): import('@/data/types').Task => ({
    id: `id-${title}`, listId: 'default', title, note: null, dueDate: null, dueTime: null, rrule: null,
    flagged: false, eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z', sort: 0, ...over,
  });

  it('trennt Wartendes von den offenen Aufgaben und nennt die Person', () => {
    const ctx = buildAppContext({
      events: [],
      tasks: [
        task('Steuer', { dueDate: '2026-07-22' }),
        task('Angebot', { id: 'w1', dueDate: '2026-07-10', waiting: true, waitingFor: 'Kostenvoranschlag', personId: 'p1' }),
      ],
      lists: [],
      notes: [],
      people: [{ id: 'p1', name: 'Dachdecker', note: null, sort: 0, createdAt: 'A' }],
      today: '2026-07-20',
    });
    expect(ctx).toContain('Warten auf (liegt bei anderen');
    expect(ctx).toContain('wartet auf Dachdecker (Kostenvoranschlag)');
    expect(ctx).toContain('Personen: Dachdecker');
    // Der entscheidende Punkt: Wartendes steht NICHT unter den offenen
    // Aufgaben und gilt NIE als überfällig.
    const offenerBlock = ctx.split('Offene Aufgaben:')[1].split('Warten auf')[0];
    expect(offenerBlock).toContain('Steuer');
    expect(offenerBlock).not.toContain('Angebot');
    expect(ctx).not.toContain('Angebot · fällig Fr 2026-07-10 (überfällig)');
  });

  it('sagt „nichts" und „keine", wenn es weder Wartendes noch Personen gibt', () => {
    const ctx = buildAppContext({ events: [], tasks: [], lists: [], notes: [], today: '2026-07-20' });
    expect(ctx).toContain('- nichts');
    expect(ctx).toContain('Personen: keine');
  });

  it('hängt die Person auch an eine ganz normale offene Aufgabe', () => {
    const ctx = buildAppContext({
      events: [],
      tasks: [task('Urlaub abstimmen', { personId: 'p1' })],
      lists: [],
      notes: [],
      people: [{ id: 'p1', name: 'Anna', note: null, sort: 0, createdAt: 'A' }],
      today: '2026-07-20',
    });
    expect(ctx).toContain('Urlaub abstimmen · Person: Anna');
  });
});

describe('buildAppContext — Kalenderzugriff', () => {
  it('sagt „unbekannt" statt „keine", wenn der Kalenderzugriff fehlt', () => {
    const ctx = buildAppContext({ events: [], tasks: [], lists: [], notes: [], today: '2026-07-20', calendarDenied: true });
    expect(ctx).toContain('keinen Kalenderzugriff');
    expect(ctx).not.toContain('Termine von heute bis Mo 2026-08-24:\n- keine');
  });
});

describe('sanitizeChatTitle', () => {
  it('streift Anführungszeichen und Label ab', () => {
    expect(sanitizeChatTitle('Titel: „Rom-Reise planen"')).toBe('Rom-Reise planen');
    expect(sanitizeChatTitle('"Packliste erstellen"')).toBe('Packliste erstellen');
  });

  it('nimmt nur die erste Zeile und entfernt Sternchen/Endpunkt', () => {
    expect(sanitizeChatTitle('**Wocheneinkauf.**\nnoch was')).toBe('Wocheneinkauf');
  });

  it('deckelt auf sechs Wörter', () => {
    expect(sanitizeChatTitle('eins zwei drei vier fünf sechs sieben acht')).toBe('eins zwei drei vier fünf sechs');
  });

  it('kürzt sehr lange Titel mit Ellipse', () => {
    const long = sanitizeChatTitle('a'.repeat(80));
    expect(long.length).toBe(48);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('promptChips', () => {
  it('gibt je Verknüpfung passende Vorschläge', () => {
    expect(promptChips('note')[0]).toContain('zusammen');
    expect(promptChips('task')[0]).toContain('Teilschritte');
    expect(promptChips('event').some((c) => c.includes('Packliste'))).toBe(true);
    expect(promptChips('none')).toContain('Plane meinen Tag');
  });

  it('liefert immer mindestens zwei Chips', () => {
    for (const link of ['note', 'task', 'event', 'none'] as const) {
      expect(promptChips(link).length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('resolveListId', () => {
  const lists = [
    { id: 'default', name: 'Erinnerungen' },
    { id: 'l-auto', name: 'Auto' },
    { id: 'l-haus', name: 'Haus & Garten' },
  ];
  it('trifft exakt, unabhängig von Groß-/Kleinschreibung und Rand-Leerzeichen', () => {
    expect(resolveListId('Auto', lists)).toBe('l-auto');
    expect(resolveListId('  haus & garten ', lists)).toBe('l-haus');
  });
  it('fällt ohne klaren Treffer auf den Eingang zurück (nie die falsche Liste)', () => {
    expect(resolveListId('Werkstatt', lists)).toBe('default');
    expect(resolveListId(undefined, lists)).toBe('default');
    expect(resolveListId('', lists)).toBe('default');
  });
});


describe('Schritte → Unteraufgaben', () => {
  it('macht offene Unteraufgaben mit eigenen IDs', () => {
    const subs = subtasksFromSchritte(['Milch', 'Brot']);
    expect(subs.map((s) => s.title)).toEqual(['Milch', 'Brot']);
    expect(subs.every((s) => !s.done)).toBe(true);
    expect(new Set(subs.map((s) => s.id)).size).toBe(2);
  });

  it('beschreibt die Checkliste für die Bestätigungskarte', () => {
    expect(describeSchritte(undefined)).toBeNull();
    expect(describeSchritte(['Milch'])).toBe('1 Schritt: Milch');
    expect(describeSchritte(['Milch', 'Brot', 'Butter', 'Äpfel'])).toBe('4 Schritte: Milch, Brot, Butter …');
  });

  // Ohne diese Regel im Prompt zerlegt das Modell die Einkaufsliste wieder in
  // Einzelaufgaben — die Regel ist der eigentliche Fix, nicht das Parsen.
  it('Prompt und Braindump-Kontext verlangen das Bündeln', () => {
    expect(SYSTEM_PROMPT).toContain('schritte');
    expect(SYSTEM_PROMPT).toContain('EINE Aufgabe „Einkaufen“');
    expect(systemPrompt('erfassen')).toContain('BÜNDELN');
  });
});

describe('Aktions-Sprache: Wiederholung, Tags, Notiz, Projekte', () => {
  it('übernimmt eine gültige Wiederholung und verwirft erfundene Formen', () => {
    const ok = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"Müll","wiederholung":"every:2w"}]}\n```');
    expect(ok.actions!.aufgaben[0].wiederholung).toBe('every:2w');
    // „jeden zweiten Montag" kann die App nicht abbilden — dann lieber einmalig
    // als mit einer kaputten Regel.
    const bad = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"X","wiederholung":"jeden 2. Montag"}]}\n```');
    expect(bad.actions!.aufgaben[0].wiederholung).toBeUndefined();
  });

  it('normalisiert Tags wie die App und nimmt auch einen Komma-String', () => {
    const a = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"X","tags":["#Arbeit"," Neues Projekt ","arbeit"]}]}\n```');
    expect(a.actions!.aufgaben[0].tags).toEqual(['arbeit', 'neues-projekt']);
    const b = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"X","tags":"haus, garten"}]}\n```');
    expect(b.actions!.aufgaben[0].tags).toEqual(['haus', 'garten']);
  });

  it('liest Projekte mit Ziel und Deadline', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"listen":[{"name":"Umzug","ziel":"Bis Ende August raus","deadline":"2026-08-31"}]}\n```',
    );
    expect(actions!.listen).toEqual([{ name: 'Umzug', ziel: 'Bis Ende August raus', deadline: '2026-08-31' }]);
  });

  it('ein Block mit NUR einem Projekt ist trotzdem gültig', () => {
    expect(extractActions('```stoa-aktionen\n{"listen":[{"name":"Umzug"}]}\n```').actions).not.toBeNull();
  });

  it('beschreibt Wiederholung und Tags für die Bestätigungskarte', () => {
    expect(describeExtras({})).toBeNull();
    expect(describeExtras({ wiederholung: 'weekly', tags: ['haus'] })).toBe('Wöchentlich · #haus');
  });
});

describe('Änderungen an bestehenden Aufgaben', () => {
  const t = (id: string, title: string): Task => ({
    id, listId: 'default', title, note: null, dueDate: null, dueTime: null, rrule: null,
    flagged: false, eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z', sort: 1,
  });

  it('das Handle nimmt den ZUFALLS-Teil der ID, nicht den Zeitstempel', () => {
    // newId() = Zeitstempel + Zufall. Zwei am selben Tag angelegte Aufgaben
    // teilen den ANFANG — nur hinten unterscheiden sie sich verlässlich.
    expect(taskHandle('m9x1a2b3cdef12')).toBe('def12'.slice(-5) === 'def12' ? 'cdef12' : '');
    expect(taskHandle('m9x1a2b3cdef12')).toHaveLength(6);
  });

  it('löst ein Handle auf — aber nie mehrdeutig oder erfunden', () => {
    const a = t('aaaaaaaa111111', 'Müll');
    const b = t('bbbbbbbb222222', 'Steuer');
    expect(resolveTaskHandle(taskHandle(a.id), [a, b])?.title).toBe('Müll');
    expect(resolveTaskHandle('ZZZZZZ', [a, b])).toBeNull();
    // Gleiches Handle zweimal → lieber nichts anfassen als das Falsche.
    const doppelt = t('cccccccc111111', 'Zwilling');
    expect(resolveTaskHandle(taskHandle(a.id), [a, doppelt])).toBeNull();
  });

  it('liest Änderungen und wirft leere Einträge weg', () => {
    const { actions } = extractActions(
      '```stoa-aktionen\n{"aenderungen":[{"handle":"abc123","datum":"2026-08-03"},{"handle":"leer"}]}\n```',
    );
    expect(actions!.aenderungen).toEqual([{ handle: 'abc123', datum: '2026-08-03' }]);
  });

  it('unterscheidet „Datum entfernen" (null) von „nicht angefasst" (fehlt)', () => {
    const weg = extractActions('```stoa-aktionen\n{"aenderungen":[{"handle":"a1","datum":null}]}\n```');
    expect(weg.actions!.aenderungen[0].datum).toBeNull();
    const unberuehrt = extractActions('```stoa-aktionen\n{"aenderungen":[{"handle":"a1","erledigt":true}]}\n```');
    expect(unberuehrt.actions!.aenderungen[0].datum).toBeUndefined();
  });

  it('beschreibt die Änderung im Klartext', () => {
    const f = (d: string) => `am ${d}`;
    expect(describeAenderung({ handle: 'x', erledigt: true }, f)).toBe('abhaken');
    expect(describeAenderung({ handle: 'x', datum: '2026-08-03', zeit: '09:00' }, f)).toBe('auf am 2026-08-03 · 09:00 Uhr');
    expect(describeAenderung({ handle: 'x', datum: null }, f)).toBe('Datum entfernen');
    expect(describeAenderung({ handle: 'x', papierkorb: true }, f)).toBe('in den Papierkorb');
  });

  it('der Prompt verbietet endgültiges Löschen und erfundene Handles', () => {
    expect(SYSTEM_PROMPT).toContain('höchstens in den Papierkorb');
    expect(SYSTEM_PROMPT).toContain('Verwende nur Kürzel, die du gesehen hast');
  });

  it('der App-Überblick trägt die Handles', () => {
    const ctx = buildAppContext({
      events: [], tasks: [t('aaaaaaaa111111', 'Müll')], lists: [], notes: [], today: '2026-07-27',
    });
    expect(ctx).toContain(`[${taskHandle('aaaaaaaa111111')}] Müll`);
  });
});

describe('Werkzeuge (Function Calling)', () => {
  const t = (o: Partial<Task> & { id: string; title: string }): Task => ({
    listId: 'default', note: null, dueDate: null, dueTime: null, rrule: null, flagged: false,
    eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z', sort: 1, ...o,
  });
  const data: ToolData = {
    today: '2026-07-27',
    lists: [
      { id: 'default', name: 'Erinnerungen', icon: 'inbox', color: '#2B5FA6', goal: null, deadline: null, sort: 0, createdAt: '2026-07-01T08:00:00.000Z' },
      { id: 'p1', name: 'Umzug', icon: 'inbox', color: '#2B5FA6', goal: null, deadline: null, sort: 1, createdAt: '2026-07-01T08:00:00.000Z' },
    ],
    tasks: [
      t({ id: 'aaaa111111', title: 'Kaution zurückfordern', listId: 'p1', tags: ['umzug'] }),
      t({ id: 'bbbb222222', title: 'Kartons kaufen', listId: 'p1', completedAt: '2026-07-20T10:00:00.000Z' }),
      t({ id: 'cccc333333', title: 'Zahnarzt anrufen' }),
    ],
    notes: [
      { id: 'n1', body: 'Umzugsplan\nSchlüssel am 30. abgeben', taskId: null, eventId: null, pinned: false, deletedAt: null, createdAt: '', updatedAt: '' },
    ],
  };

  it('die Werkzeuge sind ausschließlich LESEND — nichts darf still schreiben', () => {
    const namen = ASSISTANT_TOOLS.map((x) => x.name);
    expect(namen).toEqual(['aufgaben_suchen', 'liste_inhalt', 'termine_suchen', 'notizen_suchen', 'notiz_lesen']);
    expect(namen.some((n) => /anleg|erstell|lösch|ändern|schreib/i.test(n))).toBe(false);
  });

  it('die Abendbetrachtung ist strukturell unerreichbar', () => {
    // Kein Werkzeug dafür, und ToolData hat gar kein Journal-Feld.
    expect(JSON.stringify(ASSISTANT_TOOLS).toLowerCase()).not.toContain('journal');
    expect(JSON.stringify(ASSISTANT_TOOLS).toLowerCase()).not.toContain('betrachtung');
    expect(Object.keys(data)).not.toContain('journal');
  });

  it('findet auch Erledigtes — das steht im Überblick gar nicht', async () => {
    const alle = await runAssistantTool({ name: 'aufgaben_suchen', args: { text: 'karton' } }, data);
    expect(alle).toContain('Kartons kaufen');
    expect(alle).toContain('erledigt');
    const nurOffen = await runAssistantTool({ name: 'aufgaben_suchen', args: { erledigt: false } }, data);
    expect(nurOffen).not.toContain('Kartons kaufen');
  });

  it('filtert nach Liste und Tag', async () => {
    expect(await runAssistantTool({ name: 'aufgaben_suchen', args: { tag: '#Umzug' } }, data)).toContain('Kaution');
    expect(await runAssistantTool({ name: 'liste_inhalt', args: { name: 'umzug' } }, data)).not.toContain('Zahnarzt');
  });

  it('liest den Notiz-INHALT, den der Überblick nie zeigt', async () => {
    expect(await runAssistantTool({ name: 'notiz_lesen', args: { titel: 'Umzugsplan' } }, data)).toContain('Schlüssel am 30.');
  });

  it('antwortet ehrlich statt zu raten', async () => {
    expect(await runAssistantTool({ name: 'liste_inhalt', args: { name: 'Gibtsnicht' } }, data)).toContain('gibt es nicht');
    expect(await runAssistantTool({ name: 'notiz_lesen', args: { titel: 'Fehlt' } }, data)).toContain('Keine Notiz');
    expect(await runAssistantTool({ name: 'zaubern', args: {} }, data)).toContain('Unbekanntes Werkzeug');
  });

  it('deklariert das Nachsehen NUR, wenn es erlaubt ist — vorschlagen geht immer', () => {
    const namen = (nachsehen: boolean) =>
      (buildRequestBody({ messages: [msg('user', 'Hi', '1')], context: null, nachsehen }).tools as { functionDeclarations: { name: string }[] }[])[0]
        .functionDeclarations.map((f) => f.name);
    expect(namen(false)).toEqual(['vorschlagen']);
    expect(namen(true)).toEqual(['vorschlagen', ...ASSISTANT_TOOLS.map((t) => t.name)]);
  });

  it('findet mehrere Wörter in beliebiger Reihenfolge, nach Person und Zeitraum', async () => {
    const mehr: ToolData = {
      ...data,
      people: [{ id: 'anna', name: 'Anna', note: null, sort: 0, createdAt: '' }],
      tasks: [...data.tasks, t({ id: 'dddd444444', title: 'Geschenk besorgen', personId: 'anna', dueDate: '2026-08-10' })],
    };
    expect(await runAssistantTool({ name: 'aufgaben_suchen', args: { text: 'zurückfordern kaution' } }, mehr)).toContain('Kaution');
    expect(await runAssistantTool({ name: 'aufgaben_suchen', args: { person: 'anna' } }, mehr)).toContain('Geschenk');
    const zeit = await runAssistantTool({ name: 'aufgaben_suchen', args: { von: '2026-07-15', bis: '2026-07-31' } }, mehr);
    expect(zeit).toContain('Kartons kaufen'); // erledigt am 20.7.
    expect(zeit).not.toContain('Geschenk');
  });

  it('durchsucht Notiz-Inhalte und Termine außerhalb des Überblicks', async () => {
    expect(await runAssistantTool({ name: 'notizen_suchen', args: { text: 'schlüssel' } }, data)).toContain('„Umzugsplan“');
    const gefragt: string[][] = [];
    const mit: ToolData = {
      ...data,
      termine: async (von, bis) => {
        gefragt.push([von, bis]);
        return [{ title: 'Zahnarzt', start: new Date(2025, 2, 3, 9, 0), end: new Date(2025, 2, 3, 10, 0), allDay: false, location: 'Graz', notes: null }];
      },
    };
    expect(await runAssistantTool({ name: 'termine_suchen', args: { von: '2025-01-01', bis: '2025-12-31', text: 'zahnarzt' } }, mit)).toContain('Mo 3.3.2025 09:00–10:00: Zahnarzt (Ort: Graz)');
    expect(gefragt).toEqual([['2025-01-01', '2025-12-31']]);
    // Kein Zugriff ist etwas anderes als „keine Termine“.
    expect(await runAssistantTool({ name: 'termine_suchen', args: {} }, data)).toContain('Kein Kalenderzugriff');
  });

  it('die Runden sind gedeckelt', () => {
    expect(MAX_TOOL_ROUNDS).toBeGreaterThan(0);
    expect(MAX_TOOL_ROUNDS).toBeLessThanOrEqual(4);
  });
});

describe('Fehlersuche v1.38.0 — stille Lücken der Aktions-Sprache', () => {
  it('eine Wiederholung ohne Datum wird auf heute verankert, sonst kehrt sie nie zurück', () => {
    // resolveCompletion braucht rrule UND dueDate; ohne Datum würde die Aufgabe
    // trotz sichtbarem „Wöchentlich" einmalig abgehakt und wäre weg.
    expect(actionDueDate({ wiederholung: 'weekly' }, '2026-07-27')).toBe('2026-07-27');
    expect(actionDueDate({ datum: '2026-08-03', wiederholung: 'weekly' }, '2026-07-27')).toBe('2026-08-03');
    // Ohne Wiederholung bleibt „kein Datum" auch kein Datum.
    expect(actionDueDate({}, '2026-07-27')).toBeNull();
  });

  it('ein Block aus NUR Änderungen ist für Braindump/Sprach-Sheet leer', () => {
    const nurAenderung = extractActions('```stoa-aktionen\n{"aenderungen":[{"handle":"a1","erledigt":true}]}\n```').actions!;
    expect(nurAenderung).not.toBeNull();
    expect(hasCapturableActions(nurAenderung)).toBe(false);
    const mitAufgabe = extractActions('```stoa-aktionen\n{"aufgaben":[{"titel":"X"}]}\n```').actions!;
    expect(hasCapturableActions(mitAufgabe)).toBe(true);
  });

  it('die Checkliste ist gedeckelt — kein entgleistes Modell mit 300 Schritten', () => {
    const viele = Array.from({ length: 300 }, (_, i) => `Ding ${i}`);
    const { actions } = extractActions(
      '```stoa-aktionen\n' + JSON.stringify({ aufgaben: [{ titel: 'X', schritte: viele }] }) + '\n```',
    );
    expect(actions!.aufgaben[0].schritte).toHaveLength(SCHRITTE_LIMIT);
  });
});

describe('Bildkanal', () => {
  const bild = (n: string): AssistantImage => ({ mimeType: 'image/jpeg', data: `DATEN-${n}` });
  const parts = (images: AssistantImage[], msgs = [msg('user', 'Was steht drauf?', '1')]) =>
    buildRequestBody({ messages: msgs, context: null, images }).contents;

  it('hängt Bilder als inlineData an die Nachricht', () => {
    const c = parts([bild('a')]);
    expect(c[0].parts.slice(1)).toEqual([
      { text: 'Was steht drauf?' },
      { inlineData: { mimeType: 'image/jpeg', data: 'DATEN-a' } },
    ]);
  });

  it('ohne Bilder bleibt der Aufbau exakt wie vorher', () => {
    expect(parts([])[0].parts.slice(1)).toEqual([{ text: 'Was steht drauf?' }]);
  });

  it('hängt sie an die LETZTE Nutzer-Nachricht, nicht an die erste', () => {
    const c = parts([bild('a')], [msg('user', 'alt', '1'), msg('assistant', 'ok', '2'), msg('user', 'neu', '3')]);
    expect(c[0].parts).toHaveLength(1);
    expect(c[2].parts.at(-1)).toHaveProperty('inlineData');
  });

  it('deckelt die Anzahl — Bilder kosten ein Vielfaches von Text', () => {
    const viele = Array.from({ length: 10 }, (_, i) => bild(String(i)));
    expect(parts(viele)[0].parts).toHaveLength(2 + IMAGE_LIMIT);
  });

  it('der Prompt sagt, dass nichts dazugeraten werden darf', () => {
    expect(SYSTEM_PROMPT).toContain('BILDER');
    expect(SYSTEM_PROMPT).toContain('rate nichts dazu');
  });
});

describe('Erfassen-Modus (kurzer Prompt, JSON-Zwang)', () => {
  const voll = systemPrompt('voll');
  const erfassen = systemPrompt('erfassen');

  it('lässt weg, was beim reinen Erfassen niemand anwenden kann', () => {
    // Ohne App-Überblick gibt es keine Handles — Änderungs- und Werkzeug-Regeln
    // wären dort nur Ballast, den jede Anfrage mitbezahlt.
    expect(erfassen).not.toContain('aenderungen');
    expect(erfassen).not.toContain('aufgaben_suchen');
    expect(voll).toContain('aenderungen');
    expect(voll).toContain('aufgaben_suchen');
  });

  it('behält, was zum Erfassen nötig ist — Rolle, Sortieren, Bilder', () => {
    expect(erfassen).toContain('SO SORTIERST DU');
    expect(erfassen).toContain('BILDER');
    expect(erfassen.length).toBeLessThan(voll.length);
  });

  it('Erfassen erzwingt JSON in fester Form und hat keine Werkzeuge; sonst umgekehrt', () => {
    const body = (mode: 'voll' | 'erfassen') => buildRequestBody({ messages: [msg('user', 'Milch kaufen', '1')], context: null, mode });
    expect(body('erfassen').generationConfig).toMatchObject({ responseMimeType: 'application/json' });
    expect(body('erfassen').tools).toBeUndefined();
    expect(JSON.stringify(body('erfassen').generationConfig)).not.toContain('aenderungen');
    expect(JSON.stringify(body('voll').generationConfig)).not.toContain('response');
    expect(body('voll').tools).toBeDefined();
  });

  it('extractActions liest auch rohes JSON ohne umschließenden Block', () => {
    // Im JSON-Zwang kommt keine Prosa und keine ```-Klammer zurück.
    const roh = JSON.stringify({ aufgaben: [{ titel: 'Milch kaufen', datum: '2026-07-28' }], notizen: ['Idee'] });
    const { clean, actions } = extractActions(roh);
    expect(clean).toBe('');
    expect(actions!.aufgaben).toEqual([expect.objectContaining({ titel: 'Milch kaufen', datum: '2026-07-28' })]);
    expect(actions!.notizen).toEqual([{ text: 'Idee' }]);
  });

  it('normale Prosa bleibt Prosa — kein Fehlalarm durch den JSON-Weg', () => {
    const { clean, actions } = extractActions('Klingt gut, das trage ich so ein.');
    expect(clean).toBe('Klingt gut, das trage ich so ein.');
    expect(actions).toBeNull();
  });
});

// ——— Fehlersuche v1.48.0 ———
describe('Unlesbare Antworten führen nie in eine stumme Sackgasse', () => {
  it('rohes JSON, das sich nicht lesen lässt, bleibt als Text erhalten', () => {
    // Vorher: clean war '' und die Antwort verschwand — der Braindump kündigte
    // „Seine Antwort:" an und schwieg dann.
    const kaputt = '{"unbrauchbar": true';
    const { clean, actions } = extractActions(kaputt);
    expect(actions).toBeNull();
    expect(clean).toBe(kaputt);
  });

  it('lesbares rohes JSON bleibt der Aktions-Block (kein Rückschritt)', () => {
    const { clean, actions } = extractActions('{"aufgaben":[{"titel":"Milch"}]}');
    expect(clean).toBe('');
    expect(actions!.aufgaben[0].titel).toBe('Milch');
  });
});

describe('Wochentags-Wiederholungen im Aktions-Block', () => {
  it('nimmt "wd:1,4" an und verwirft Unsinn', () => {
    const block = (w: string) =>
      extractActions('Gut.\n```stoa-aktionen\n' + JSON.stringify({ aufgaben: [{ titel: 'Sport', wiederholung: w }] }) + '\n```').actions!
        .aufgaben[0].wiederholung;
    expect(block('wd:1,4')).toBe('wd:1,4');
    expect(block('weekdays')).toBe('weekdays');
    // Ungültiges fällt weg — lieber einmalig als kaputt (UEBERGABE §8.17).
    expect(block('wd:9')).toBeUndefined();
    expect(block('jeden montag')).toBeUndefined();
  });

  it('der Prompt nennt die Form, sonst benutzt sie niemand', () => {
    expect(FELDER('voll')).toContain('wd:1,4');
    expect(FELDER('erfassen')).toContain('wd:1,4');
  });
});

describe('actionDueDate mit festen Wochentagen', () => {
  it('verankert das abgeleitete Datum, respektiert aber ein genanntes', () => {
    // Dienstag, 28.07.2026.
    expect(actionDueDate({ wiederholung: 'wd:1,4' }, '2026-07-28')).toBe('2026-07-30');
    // Der Assistent hat ein Datum genannt — das ist eine Aussage, keine Ableitung.
    expect(actionDueDate({ datum: '2026-07-28', wiederholung: 'wd:1,4' }, '2026-07-28')).toBe('2026-07-28');
    // Ohne Wiederholung bleibt es wie bisher.
    expect(actionDueDate({}, '2026-07-28')).toBeNull();
    expect(actionDueDate({ wiederholung: 'weekly' }, '2026-07-28')).toBe('2026-07-28');
  });
});

describe('Abgeschnittene Antworten (Token-Limit)', () => {
  // Gemeldet in v1.53.2: Auf dem Bildschirm stand rohes JSON. Ursache war eine
  // Antwort, die mitten im Aktions-Block endete — ACTION_RE braucht die
  // schließende Klammer und greift dann GAR NICHT, also wurde alles zu Prosa.
  const abgeschnitten =
    'Ich habe die Einkaufsliste als Aufgabe angelegt.\n\n```stoa-aktionen\n{\n  "aufgaben": [\n    {\n      "titel';

  it('zeigt die Prosa und wirft den angefangenen Block weg', () => {
    const { clean, actions } = extractActions(abgeschnitten);
    expect(clean).toBe('Ich habe die Einkaufsliste als Aufgabe angelegt.');
    expect(clean).not.toContain('stoa-aktionen');
    expect(clean).not.toContain('aufgaben');
    expect(actions).toBeNull();
  });

  it('ein vollständiger Block wird weiterhin normal gelesen', () => {
    const ganz = 'Gut.\n\n```stoa-aktionen\n{"aufgaben":[{"titel":"Milch"}]}\n```';
    const { clean, actions } = extractActions(ganz);
    expect(clean).toBe('Gut.');
    expect(actions!.aufgaben[0].titel).toBe('Milch');
  });

  it('reine Prosa ohne Klammer bleibt unangetastet', () => {
    expect(extractActions('Klingt gut.').clean).toBe('Klingt gut.');
  });
});

describe('ortZusatz', () => {
  it('hängt den Ort mit Trenner an — an allen vier Anzeigestellen dieselbe Form', () => {
    expect(ortZusatz({ ort: 'Bahnhofstraße 4' })).toBe(' · Bahnhofstraße 4');
  });

  it('bleibt leer, wenn kein Ort da ist', () => {
    expect(ortZusatz({})).toBe('');
    expect(ortZusatz({ ort: '' })).toBe('');
    expect(ortZusatz({ ort: '   ' })).toBe('');
  });
});

describe('Prompt-Regel zum Ort', () => {
  it('erlaubt freie Orte, verbietet aber das Erfinden', () => {
    expect(FELDER('voll')).toContain('nie raten');
    expect(FELDER('erfassen')).toContain('"ort"');
  });
});

describe('mehrtägige Termine im Aktions-Block', () => {
  it('liest ein enddatum mit — und wirft eines vor dem Beginn weg', () => {
    const text =
      '```stoa-aktionen\n{"termine":[' +
      '{"titel":"Urlaub","datum":"2026-08-03","enddatum":"2026-08-10"},' +
      '{"titel":"Kino","datum":"2026-08-03"},' +
      '{"titel":"Unsinn","datum":"2026-08-10","enddatum":"2026-08-03"},' +
      '{"titel":"Krumm","datum":"2026-08-03","enddatum":"10.8."}]}\n```';
    const { actions } = extractActions(text);
    expect(actions?.termine[0].enddatum).toBe('2026-08-10');
    expect(actions?.termine[1].enddatum).toBeUndefined();
    // Ein Ende VOR dem Anfang wäre ein Termin, der vor seinem Anfang endet.
    expect(actions?.termine[2].enddatum).toBeUndefined();
    // Kein ISO-Datum → weg, statt es dem Kalender unterzuschieben.
    expect(actions?.termine[3].enddatum).toBeUndefined();
  });

  it('der Prompt verlangt das Ende im Feld statt in der Notiz', () => {
    expect(FELDER('voll')).toContain('Letzter Tag EINSCHLIESSLICH');
  });
});

describe('terminDatum', () => {
  const fmt = (d: string) => d.slice(8) + '.' + d.slice(5, 7) + '.';

  it('zeigt eine Spanne, wenn der Termin mehrere Tage dauert', () => {
    expect(terminDatum({ datum: '2026-08-03', enddatum: '2026-08-10' }, fmt)).toBe('03.08. – 10.08.');
  });

  it('zeigt EIN Datum, wenn es nur einen Tag gibt', () => {
    expect(terminDatum({ datum: '2026-08-03' }, fmt)).toBe('03.08.');
    expect(terminDatum({ datum: '2026-08-03', enddatum: '2026-08-03' }, fmt)).toBe('03.08.');
  });
});

describe('terminUnter — EINE Form für alle vier Anzeigestellen', () => {
  const fmt = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.`;

  it('Datum · Zeit · Ort', () => {
    expect(terminUnter({ datum: '2026-08-03', start: '10:00', ende: '11:00', ort: 'Bahnhofstraße 4' }, fmt)).toBe(
      '03.08. · 10:00–11:00 · Bahnhofstraße 4',
    );
  });

  it('ohne Uhrzeit: ganztägig', () => {
    expect(terminUnter({ datum: '2026-08-03' }, fmt)).toBe('03.08. · ganztägig');
  });

  it('ohne Endzeit steht nur der Beginn', () => {
    expect(terminUnter({ datum: '2026-08-03', start: '10:00' }, fmt)).toBe('03.08. · 10:00');
  });

  it('mehrtägig wird zur Spanne', () => {
    expect(terminUnter({ datum: '2026-08-03', enddatum: '2026-08-10' }, fmt)).toBe('03.08. – 10.08. · ganztägig');
  });

  it('kein leerer Trenner, wenn der Ort fehlt', () => {
    expect(terminUnter({ datum: '2026-08-03', start: '10:00' }, fmt).endsWith('·')).toBe(false);
    expect(terminUnter({ datum: '2026-08-03', start: '10:00' }, fmt)).not.toContain('·  ');
  });
});

describe('Der Kalender-Blick des Assistenten', () => {
  const ev = (title: string, start: Date, end: Date, o: { allDay?: boolean; location?: string | null } = {}) => ({
    title,
    start,
    end,
    allDay: o.allDay ?? false,
    location: o.location ?? null,
  });
  const leer = { tasks: [], lists: [], notes: [], today: '2026-07-30' };

  it('zeigt BEIDE Termine eines Tages — nicht nur den ersten', () => {
    const ctx = buildAppContext({
      ...leer,
      events: [
        ev('InsidePuff', new Date(2026, 7, 2), new Date(2026, 7, 3), { allDay: true }),
        ev('Outdoor-Training', new Date(2026, 7, 2, 17, 0), new Date(2026, 7, 2, 19, 0), {
          location: 'Stadionstraße 1, 8200 Gleisdorf',
        }),
      ],
    });
    expect(ctx).toContain('InsidePuff');
    expect(ctx).toContain('Outdoor-Training');
  });

  it('nennt den Ort, wenn einer da ist', () => {
    const ctx = buildAppContext({
      ...leer,
      events: [ev('Training', new Date(2026, 7, 2, 17, 0), new Date(2026, 7, 2, 19, 0), { location: 'Stadionstraße 1' })],
    });
    expect(ctx).toContain('(Ort: Stadionstraße 1)');
  });

  it('macht aus einem GANZTÄGIGEN Termin keinen zweitägigen', () => {
    // EventKit speichert das Ende exklusiv (00:00 des Folgetags). Ohne die
    // Rückrechnung stünde hier „So 2.8. bis Mo 3.8.".
    const ctx = buildAppContext({
      ...leer,
      events: [ev('InsidePuff', new Date(2026, 7, 2), new Date(2026, 7, 3), { allDay: true })],
    });
    expect(ctx).toContain('So 2.8. ganztägig: InsidePuff');
    expect(ctx).not.toContain('bis Mo 3.8.');
  });

  it('zeigt eine mehrtägige Spanne als Spanne', () => {
    const ctx = buildAppContext({
      ...leer,
      events: [ev('Urlaub', new Date(2026, 7, 3), new Date(2026, 7, 11), { allDay: true })],
    });
    expect(ctx).toContain('Mo 3.8. bis Mo 10.8. ganztägig: Urlaub');
  });

  it('zeigt auch einen mehrtägigen Termin MIT Uhrzeit richtig', () => {
    const ctx = buildAppContext({
      ...leer,
      events: [ev('Seminar', new Date(2026, 7, 7, 9, 0), new Date(2026, 7, 9, 16, 0))],
    });
    expect(ctx).toContain('Fr 7.8. 09:00 bis So 9.8. 16:00: Seminar');
  });
});

describe('mitlesen', () => {
  it('verbirgt nur den Aktions-Block, nicht jeden Code', () => {
    expect(mitlesen('So geht es:\n```\nls -la\n```\nFertig.')).toContain('Fertig.');
    expect(mitlesen('Gern.\n\n```stoa-aktionen\n{"auf')).toBe('Gern.');
  });
});

describe('Änderungen: Wiederholung, Notiz, Schritte, entfernen', () => {
  it('liest sie, führt doppelte Kürzel zusammen und beschreibt sie', () => {
    const a = leseVorschlag({
      aenderungen: [
        { handle: '[abc123]', schritte: ['Kleber'], notiz: 'Baumarkt' },
        { handle: 'abc123', schritte: ['Pinsel'], wiederholung: 'weekly', notiz: 'Bis 18 Uhr' },
        { handle: 'def456', entfernen: ['wartet_auf', 'wiederholung'] },
        { handle: 'nichts' },
      ],
    })!;
    expect(a.aenderungen).toHaveLength(2);
    expect(a.aenderungen[0]).toMatchObject({ handle: 'abc123', schritte: ['Kleber', 'Pinsel'], notiz: 'Baumarkt\nBis 18 Uhr', wiederholung: 'weekly' });
    expect(a.aenderungen[1]).toMatchObject({ wartet_auf: null, wiederholung: null });
    const wort = describeAenderung(a.aenderungen[0], (d) => d);
    expect(wort).toContain('Wöchentlich');
    expect(wort).toContain('2 Schritte: Kleber, Pinsel');
    expect(wort).toContain('Notiz dazu: Baumarkt');
    expect(describeAenderung(a.aenderungen[1], (d) => d)).toContain('nicht mehr wiederholen');
  });
});

describe('Kontexte für den Chat', () => {
  it('ganztägige Termine: örtliche Tage für die Such-Links, der letzte Tag ist der letzte', () => {
    const ctx = buildEventContext({ key: 'rom', title: 'Rom', start: new Date(2026, 7, 3), end: new Date(2026, 7, 6), allDay: true, location: null, notes: null } as Parameters<typeof buildEventContext>[0]);
    expect(ctx).toContain('Check-in-Datum (ISO): 2026-08-03');
    expect(ctx).toContain('Check-out-Datum (ISO): 2026-08-05');
    expect(ctx).toContain('Beginn: Mo');
    expect(ctx).toContain('Ende: Mi');
  });

  it('eine verknüpfte Aufgabe trägt ihr Kürzel — sonst kann „zerleg das“ nur Neues anlegen', () => {
    const t = { id: 'aaaaaaaa111111', title: 'Umzug', note: null, dueDate: null, dueTime: null, rrule: null, subtasks: [], tags: [] } as unknown as Task;
    expect(buildTaskContext(t)).toContain('[111111]');
  });
});

describe('askAssistant — eine Antwort von Anfang bis Ende', () => {
  const t = (id: string, title: string) =>
    ({ id, listId: 'default', title, note: null, dueDate: null, dueTime: null, rrule: null, flagged: false, eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [], createdAt: '', sort: 1 }) as Task;
  const toolData: ToolData = {
    today: '2026-07-27',
    tasks: [t('xxxxabc123', 'Zahnarzt')],
    lists: [{ id: 'default', name: 'Erinnerungen' }] as ToolData['lists'],
    notes: [{ id: 'n', body: 'Gästeliste\nAnna, Papa', deletedAt: null }] as ToolData['notes'],
  };
  const [A, B] = MODEL_CHAIN;
  const frag = (opts: Parameters<typeof askAssistant>[4] = {}) => askAssistant('k', [msg('user', 'Verschieb den Zahnarzt', '1')], 'Überblick', null, { toolData, ...opts });

  beforeEach(() => vergissModelle());
  afterAll(() => setzeFetch(null));

  it('Text und Karte kommen getrennt an und landen in EINER Nachricht', async () => {
    google({ [A]: [{ teile: [text('Passt.'), ruf('vorschlagen', { aenderungen: [{ handle: 'abc123', datum: '2026-07-29' }] })] }] });
    const { clean, actions } = extractActions(await frag());
    expect(clean).toBe('Passt.');
    expect(actions?.aenderungen).toEqual([{ handle: 'abc123', datum: '2026-07-29' }]);
  });

  it('schlägt nach und schickt Kennung, Signatur und Ergebnis zurück', async () => {
    const teil = ruf('notiz_lesen', { titel: 'Gästeliste' }, { thoughtSignature: 'SIG' });
    const an = google({ [A]: [{ teile: [text('Ich sehe nach …'), teil] }, { teile: [text('Anna und Papa.')] }] });
    let gezeigt = '';
    expect(await frag({ onDelta: (d) => (gezeigt += d), onNeu: () => (gezeigt = '') })).toBe('Anna und Papa.');
    expect(gezeigt).toBe('Anna und Papa.');
    const [modellzug, antwort] = an[1].body.contents.slice(-2);
    expect(modellzug).toEqual({ role: 'model', parts: [text('Ich sehe nach …'), teil] });
    expect(antwort.parts[0].functionResponse).toMatchObject({ id: 'id-notiz_lesen', name: 'notiz_lesen', response: { result: expect.stringContaining('Anna, Papa') } });
  });

  it('ein erfundenes Kürzel geht EINMAL zurück, die berichtigte Karte gilt', async () => {
    const karte = (handle: string) => ({ teile: [ruf('vorschlagen', { aenderungen: [{ handle, erledigt: true }] })] });
    const an = google({ [A]: [karte('zzz999'), karte('abc123')] });
    expect(extractActions(await frag()).actions?.aenderungen).toEqual([{ handle: 'abc123', erledigt: true }]);
    expect(JSON.stringify(an[1].body.contents.at(-1))).toContain('zzz999');
  });

  it('fragt das Modell stattdessen nach, bleibt nichts Unbekanntes auf der Karte', async () => {
    google({
      [A]: [
        { teile: [ruf('vorschlagen', { aenderungen: [{ handle: 'zzz999', erledigt: true }], notizen: ['Merken'] })] },
        { teile: [text('Welche Aufgabe meinst du?')] },
      ],
    });
    const { clean, actions } = extractActions(await frag());
    expect(clean).toBe('Welche Aufgabe meinst du?');
    expect(actions?.aenderungen).toEqual([]);
    expect(actions?.notizen).toEqual([{ text: 'Merken' }]);
  });

  it('die Woche braucht einen Text — kommt nur die Karte, wird er nachgefordert', async () => {
    const plan = () => ({ [A]: [{ teile: [ruf('vorschlagen', { notizen: ['x'] })] }, { teile: [text('Mittwoch wird eng.')] }] });
    google(plan());
    expect(extractActions(await frag({ textNoetig: true }))).toMatchObject({ clean: 'Mittwoch wird eng.', actions: { notizen: [{ text: 'x' }] } });
    google(plan());
    expect(extractActions(await frag())).toMatchObject({ clean: '', actions: { notizen: [{ text: 'x' }] } });
  });

  it('scheitert die Nachbesserung, bleibt, was schon da war', async () => {
    google({ [A]: [{ teile: [text('Zwei Dinge.'), ruf('vorschlagen', { aenderungen: [{ handle: 'zzz999', erledigt: true }], notizen: ['Merken'] })] }] }, { status: 400, fehler: { status: 'FAILED_PRECONDITION' } });
    expect(extractActions(await frag())).toMatchObject({ clean: 'Zwei Dinge.', actions: { aenderungen: [], notizen: [{ text: 'Merken' }] } });
  });

  it('versteht ein anderes Modell die Signaturen nicht, bekommt es das Nachgesehene als Text', async () => {
    const an = google({
      [A]: [{ teile: [ruf('notiz_lesen', { titel: 'Gästeliste' }, { thoughtSignature: 'SIG' })] }, { status: 503 }],
      [B]: [{ status: 400, fehler: { message: 'Thought signature is not valid.' } }, { teile: [text('Anna und Papa.')] }],
    }, { status: 503 });
    expect(await frag()).toBe('Anna und Papa.');
    expect(JSON.stringify(an.at(-1)?.body.contents.at(-1))).toContain('Du hast schon nachgesehen');
  });

  it('gräbt nicht ewig: nach den Runden gibt es nur noch Antwort oder Vorschlag', async () => {
    const suche = { teile: [ruf('liste_inhalt', { name: 'Erinnerungen' })] };
    const an = google({ [A]: [...Array.from({ length: MAX_TOOL_ROUNDS }, () => suche), { teile: [text('Fertig.')] }] });
    expect(await frag()).toBe('Fertig.');
    expect(JSON.stringify(an.at(-1)?.body.toolConfig)).toContain('"allowedFunctionNames":["vorschlagen"]');
  });

  it('eine Checkliste ohne offene Notiz wird eine Notiz statt zu verschwinden', async () => {
    const plan = () => ({ [A]: [{ teile: [ruf('vorschlagen', { checkliste: ['Zelt', 'Lampe'] })] }] });
    google(plan());
    expect(extractActions(await frag()).actions?.notizen).toEqual([{ text: 'Checkliste\n- [ ] Zelt\n- [ ] Lampe' }]);
    google(plan());
    expect(extractActions(await frag({ mitCheckliste: true })).actions?.checkliste).toEqual(['Zelt', 'Lampe']);
  });

  it('angekündigt, aber nicht mitgeschickt: die Karte wird nachgefordert', async () => {
    const an = google({ [A]: [{ teile: [text('Hier ein Vorschlag für eine Einkaufsliste zum Brunch:')] }, { teile: [ruf('vorschlagen', { aufgaben: [{ titel: 'Einkaufen', schritte: ['Eier', 'Brot'] }] })] }] });
    let gezeigt = '';
    const { clean, actions } = extractActions(await frag({ onDelta: (d) => (gezeigt += d), onNeu: () => (gezeigt = '') }));
    expect(clean).toBe('Hier ein Vorschlag für eine Einkaufsliste zum Brunch:');
    expect(actions?.aufgaben[0].schritte).toEqual(['Eier', 'Brot']);
    expect(gezeigt).toBe('');
    expect(JSON.stringify(an[1].body.contents.at(-1))).toContain('kündigt etwas an');
  });

  it('kommt sie auch dann nicht, steht ein ehrlicher Fehler statt eines halben Satzes', async () => {
    const an = google({ [A]: [{ teile: [text('Hier ein Vorschlag:')] }, { teile: [text('Hier mein Vorschlag:')] }] });
    await expect(frag()).rejects.toThrow('kam nicht mit');
    expect(an).toHaveLength(2);
    google({ [A]: [{ teile: [text('Morgen steht an:')] }, { teile: [text('Morgen ist nichts eingetragen.')] }] });
    expect(await frag()).toBe('Morgen ist nichts eingetragen.');
  });

  it('das Nachfordern übersteht auch einen Modellwechsel', async () => {
    const an = google({
      [A]: [{ teile: [{ ...text('Hier ein Vorschlag:'), thoughtSignature: 'SIG' }] }, { status: 503 }],
      [B]: [{ status: 400, fehler: { message: 'Thought signature is not valid.' } }, { teile: [ruf('vorschlagen', { aufgaben: [{ titel: 'Einkaufen' }] })] }],
    }, { status: 503 });
    expect(extractActions(await frag()).actions?.aufgaben[0].titel).toBe('Einkaufen');
    expect(JSON.stringify(an.at(-1)?.body.contents.at(-1))).toContain('kündigt etwas an');
  });

  it('bleibt von der Karte nichts übrig, bleibt auch die Ankündigung nicht stehen', async () => {
    const runde = () => ({ teile: [text('Ich hake das ab.'), ruf('vorschlagen', { aenderungen: [{ handle: 'zzz999', erledigt: true }] })] });
    google({ [A]: [{ ...runde(), teile: [text('Hier ein Vorschlag:'), runde().teile[1]] }, { teile: [text('Hier ein Vorschlag:'), runde().teile[1]] }] });
    await expect(frag()).rejects.toThrow('nicht eindeutig gefunden');
  });

  it('kuendigtAn hält fertige Antworten und Rückfragen nicht auf', () => {
    for (const s of ['**Einkaufsliste:**', 'Ich lege dir das an.', 'Hier ist mein Vorschlag.', 'Ich habe den Termin verschoben.', 'Ich ändere das gleich.']) expect([s, kuendigtAn(s)]).toEqual([s, true]);
    for (const s of ['Welchen Termin meinst du?', 'Der Zahnarzt ist am Freitag um 10 Uhr eingetragen.', 'Ich habe nichts gefunden, das eingetragen wäre.', 'Hier sind deine Termine:\n- Zahnarzt', 'Morgen ist frei.', 'Gern.']) expect([s, kuendigtAn(s)]).toEqual([s, false]);
  });

  it('eine am Längenlimit gekappte Antwort sagt das dazu', async () => {
    google({ [A]: [{ teile: [text('Sehr lang')], ende: 'MAX_TOKENS' }] });
    expect(await frag()).toContain('hier abgebrochen');
  });

  it('pruefeVorschlag nennt unbekannte Listen, außer sie entstehen gerade', () => {
    const roh = { aufgaben: [{ titel: 'A', liste: 'Garten' }] };
    const pruefe = (r: object) => pruefeVorschlag(r, leseVorschlag(r), { tasks: [], lists: [{ name: 'Erinnerungen' }] });
    expect(pruefe(roh)[0]).toContain('„Garten“');
    expect(pruefe({ ...roh, listen: [{ name: 'Garten' }] })).toEqual([]);
    expect(pruefe({ termine: [{ titel: 'Kino' }], notizen: ['x'] })[0]).toContain('Kino');
  });

  it('Erfassen: unlesbar → ein strengerer Versuch, dann die Antwort zeigen', async () => {
    const an = google({ [A]: [{ teile: [text('Klar!')] }, { teile: [text('{"aufgaben":[{"titel":"Milch"}]}')] }] });
    expect((await erfasse('k', 'milch', null, { listen: ['Einkauf'] })).actions?.aufgaben[0].titel).toBe('Milch');
    expect(JSON.stringify(an[0].body)).not.toContain('WICHTIG: Deine letzte');
    expect(JSON.stringify(an[1].body)).toContain('WICHTIG: Deine letzte');
    google({ [A]: [{ teile: [text('Hm.')] }, { teile: [text('Weiß nicht.')] }] });
    expect(await erfasse('k', 'milch', null, { listen: [] })).toEqual({ actions: null, antwort: 'Weiß nicht.' });
  });
});

describe('Bestehendes ändern — Termine, Notizen, Listen, Personen', () => {
  const heute = '2026-07-27';
  const zahnarzt = { key: 'z1', id: 'z1', title: 'Zahnarzt', notes: null, location: 'Wien', allDay: false, start: new Date(2026, 6, 28, 15), end: new Date(2026, 6, 28, 16), recurring: false, personen: ['Anna'] };
  const feiertag = { ...zahnarzt, key: 'f1', id: 'f1', title: 'Feiertag', nurLesen: true };
  const notiz = { id: 'xxxxxxnotiz1', body: 'Rezept\n200 g Mehl\n- [ ] Eier', deletedAt: null, pinned: false, updatedAt: 'S1', listId: null, personId: null } as unknown as ToolData['notes'][number];
  const daten = (gesehen = [zahnarzt, feiertag]): ToolData => ({
    today: heute,
    tasks: [],
    lists: [{ id: 'default', name: 'Erinnerungen' }, { id: 'u', name: 'Umzug' }] as ToolData['lists'],
    notes: [notiz],
    people: [{ id: 'p', name: 'Anna' }] as ToolData['people'],
    termine: async () => [zahnarzt],
    gesehen: { termine: [...gesehen], notizen: new Set() },
  });
  const T = terminKuerzel('z1');
  const N = notizKuerzel(notiz.id);
  const [A] = MODEL_CHAIN;
  const frag = (d: ToolData | null, extra = {}) => askAssistant('k', [msg('user', 'mach', '1')], 'Überblick', null, { toolData: d, ...extra });
  beforeEach(() => vergissModelle());
  afterEach(() => setzeFetch(null));

  it('der Überblick nennt Kürzel, wer dabei ist und was nur lesbar ist', () => {
    const ctx = buildAppContext({ events: [zahnarzt, feiertag], tasks: [], lists: [], notes: [notiz], people: [], today: heute, bis: '2026-08-31' });
    expect(ctx).toContain(`[${T}]`);
    expect(ctx).toContain('mit Anna');
    expect(ctx).toContain('nur lesbar');
    expect(ctx).toContain(`[${N}] „Rezept“`);
  });

  it('eine Erinnerung geht auch an Terminen, die sich nur lesen lassen — sonst nichts', async () => {
    const F = terminKuerzel('f1');
    google({ [A]: [{ teile: [ruf('vorschlagen', { terminAenderungen: [{ handle: F, erinnerung: '60' }], termine: [{ titel: 'Brunch', datum: '2026-08-02', start: '10:00', erinnerung: -1 }] })] }] });
    const actions = extractActions(await frag(daten())).actions!;
    expect(actions.terminAenderungen[0].erinnerung).toBe(60);
    expect(terminUnter(actions.termine[0], (d) => d)).toContain('ohne Erinnerung');
    expect(nurErinnerung(actions.terminAenderungen[0])).toBe(true);
    expect(nurErinnerung({ ...actions.terminAenderungen[0], titel: 'Neu' })).toBe(false);
  });

  it('die Karte trägt ihr Ziel — auch durch Speichern und Lesen hindurch', async () => {
    google({ [A]: [{ teile: [ruf('vorschlagen', { terminAenderungen: [{ handle: `[${T}]`, datum: '2026-07-30' }] })] }] });
    const { actions } = extractActions(await frag(daten()));
    expect(actions!.terminAenderungen[0]).toMatchObject({ datum: '2026-07-30', bezug: { key: 'z1', titel: 'Zahnarzt', ganztags: false } });
  });

  const ordner = [
    { id: 'r', name: 'Reisen', parentId: null, smart: null },
    { id: 'i', name: 'Italien', parentId: 'r', smart: null },
    { id: 'g', name: 'Grün', parentId: null, smart: { alle: true, tags: ['garten'] } },
  ].map((f) => ({ ...f, sort: 0, createdAt: '' }));
  const mitOrdnern = (): ToolData => ({ ...daten(), ordner, notes: [notiz, { ...notiz, id: 'yyyyyyrom001', body: 'Rom\n#garten', folderId: 'i' }] });

  it('der Überblick nennt Ordner, wo eine Notiz liegt, und die Tags', () => {
    const d = mitOrdnern();
    const ctx = buildAppContext({ events: [], tasks: [], lists: [], notes: d.notes, people: [], ordner, today: heute });
    expect(ctx).toContain('„Rom“ (Reisen / Italien)');
    expect(ctx).toContain('Ordner für Notizen: Reisen, Reisen / Italien, Grün (sammelt #garten)');
    expect(ctx).toContain('Tags: #garten');
  });

  it('sucht Notizen in einem Ordner samt Unterordnern und nach Tag', async () => {
    const such = (args: Record<string, unknown>) => runAssistantTool({ name: 'notizen_suchen', args }, mitOrdnern());
    expect(await such({ ordner: 'Reisen' })).toContain('„Rom“ (Reisen / Italien)');
    expect(await such({ ordner: 'Grün' })).toContain('„Rom“');
    expect(await such({ tag: '#Garten' })).not.toContain('Rezept');
    expect(await such({ ordner: 'Weg' })).toContain('Vorhanden: Reisen, Reisen / Italien, Grün');
    expect(await such({})).toContain('Gib Suchwörter');
  });

  it('beanstandet unbekannte und sammelnde Ordner und Tags, die es nicht gibt', () => {
    const d = mitOrdnern();
    const pruef = (raw: object) => pruefeVorschlag(raw, leseVorschlag(raw), { tasks: [], lists: d.lists, notes: d.notes, ordner });
    expect(pruef({ notizen: [{ text: 'a', ordner: 'Italien' }, { text: 'b', ordner: 'Neu' }], ordner: [{ name: 'Neu', in: 'reisen/italien' }] })).toEqual([]);
    expect(pruef({ notizen: [{ text: 'b', ordner: 'Reisen / Neu' }], ordner: [{ name: 'Neu', in: 'Reisen' }] })).toEqual([]);
    expect(pruef({ notizen: [{ text: 'b', ordner: 'Fehlt' }] })[0]).toContain('gibt es nicht');
    expect(pruef({ notizAenderungen: [{ handle: N, ordner: 'Grün' }] })[0]).toContain('sammelt');
    expect(pruef({ ordnerAenderungen: [{ name: 'Reisen', in: 'Italien' }] })[0]).toContain('in sich selbst');
    expect(pruef({ tagAenderungen: [{ tag: 'gibtsnicht', neuer_name: 'x' }] })[0]).toContain('#gibtsnicht');
  });

  it('eine Karte mit Ordnern übersteht Speichern und Lesen; Vorhandenes wird nicht noch einmal angelegt', async () => {
    google({ [A]: [{ teile: [ruf('vorschlagen', { ordner: [{ name: 'Reisen' }, { name: 'Kochen' }], notizen: [{ text: 'Suppe\n- a', ordner: 'Kochen' }], ordnerAenderungen: [{ name: 'Italien', entfernen: ['in'] }], tagAenderungen: [{ tag: '#Garten', neuer_name: 'Grün' }] })] }] });
    const { actions } = extractActions(await frag(mitOrdnern()));
    expect(actions).toMatchObject({ ordner: [{ name: 'Kochen' }], notizen: [{ text: 'Suppe\n- a', ordner: 'Kochen' }], ordnerAenderungen: [{ name: 'Italien', in: null }], tagAenderungen: [{ tag: 'garten', neuer_name: 'grün' }] });
  });

  it('ein Bezug aus dem Modell gilt nie — nur der eigene', async () => {
    const falsch = { key: 'fremd', id: 'fremd', titel: 'X', start: '2026-01-01T00:00:00Z', ende: '2026-01-01T01:00:00Z' };
    google({ [A]: [{ teile: [ruf('vorschlagen', { terminAenderungen: [{ handle: T, titel: 'Neu', bezug: falsch }] })] }] });
    expect(extractActions(await frag(daten())).actions!.terminAenderungen[0].bezug!.key).toBe('z1');
  });

  it('eine neue Aufgabe hängt sich an einen Termin — auch an einen nur lesbaren', async () => {
    const falsch = { key: 'fremd', id: 'fremd', titel: 'X', start: '2026-01-01T00:00:00Z', ende: '2026-01-01T01:00:00Z' };
    google({ [A]: [{ teile: [ruf('vorschlagen', { aufgaben: [
      { titel: 'Befund holen', datum: '2026-07-27', termin: T, terminBezug: falsch },
      { titel: 'Einkaufen', termin: 'feiertag' },
    ] })] }] });
    const { actions } = extractActions(await frag(daten()));
    expect(actions!.aufgaben.map((x) => x.terminBezug?.id)).toEqual(['z1', 'f1']);
    expect(vorschlagZeilen(actions!, [], heute)[0].unter).toContain('zum Termin „Zahnarzt“');
  });

  it('… und an einen, der auf derselben Karte entsteht — auch durch Speichern hindurch', async () => {
    google({ [A]: [{ teile: [ruf('vorschlagen', { termine: [{ titel: 'Kino', datum: '2026-08-01' }, { titel: 'Brunch', datum: '2026-08-02' }], aufgaben: [{ titel: 'Einkaufen', datum: '2026-08-01', termin: 'Brunch' }] })] }] });
    const { actions } = extractActions(await frag(daten()));
    expect(actions!.aufgaben[0]).toMatchObject({ terminNeu: 'neu-2' });
    // Umbenannt und die andere Zeile abgewählt: die Zuordnung hält.
    actions!.termine[1].titel = 'Brunch bei Anna';
    expect(nurGewaehlte(actions!, new Set(['t0'])).termine[0].marke).toBe('neu-2');
    expect(vorschlagZeilen(actions!, [], heute)[0].unter).toContain('zum Termin „Brunch bei Anna“');
  });

  it('ein unbekannter Termin und eine Frist von gestern gehen einmal zurück', async () => {
    const vorschlag = { aufgaben: [{ titel: 'Einkaufen', datum: '2026-07-26', termin: 'Brunch' }] };
    const an = google({ [A]: [{ teile: [ruf('vorschlagen', vorschlag)] }, { teile: [ruf('vorschlagen', vorschlag)] }] });
    const { actions } = extractActions(await frag(daten()));
    const zurueck = JSON.stringify(an[1].body.contents.at(-1));
    expect(zurueck).toContain('„Brunch“');
    expect(zurueck).toContain('schon vorbei');
    expect(actions!.aufgaben[0].termin).toBeUndefined();
  });

  it('der Überblick sagt, welche Aufgabe an welchem Termin hängt', () => {
    const a = { id: 'xxxxabc123', listId: 'default', title: 'Befund holen', note: null, dueDate: heute, dueTime: null, rrule: null, eventId: 'z1', completedAt: null, tags: [], subtasks: [] } as unknown as Task;
    expect(buildAppContext({ events: [zahnarzt], tasks: [a], lists: [], notes: [], people: [], today: heute })).toContain('zum Termin „Zahnarzt“');
  });

  it('Braindump: Aufgaben hängen am Termin aus demselben Wurf', async () => {
    google({ [A]: [{ teile: [text(JSON.stringify({ termine: [{ titel: 'Brunch', datum: '2026-08-02' }], aufgaben: [{ titel: 'Einkaufen', termin: 'Brunch' }] }))] }] });
    expect((await erfasse('k', 'x', null, { listen: [] })).actions!.aufgaben[0].terminNeu).toBe('neu-1');
  });

  it('unbekannt oder nur lesbar: einmal zurück ans Modell, dann fällt es weg', async () => {
    const vorschlag = { terminAenderungen: [{ handle: 'T-000000', absagen: true }, { handle: terminKuerzel('f1'), absagen: true }, { handle: T, absagen: true }] };
    const anfragen = google({ [A]: [{ teile: [ruf('vorschlagen', vorschlag)] }, { teile: [ruf('vorschlagen', vorschlag)] }] });
    const { actions } = extractActions(await frag(daten()));
    expect(JSON.stringify(anfragen[1].body.contents)).toContain('nur lesen');
    expect(actions!.terminAenderungen.map((c) => c.bezug!.key)).toEqual(['z1']);
  });

  it('ein Termin außerhalb des Überblicks wird durch Nachsehen änderbar', async () => {
    google({ [A]: [{ teile: [ruf('termine_suchen', { text: 'zahn' })] }, { teile: [ruf('vorschlagen', { terminAenderungen: [{ handle: T, start: '10:00' }] })] }] });
    expect(extractActions(await frag(daten([]))).actions!.terminAenderungen).toHaveLength(1);
  });

  it('der ganze Text einer Notiz ist nur ersetzbar, wenn sie gelesen wurde', async () => {
    const neu = { notizAenderungen: [{ handle: N, text: 'Rezept\nneu' }] };
    google({ [A]: [{ teile: [ruf('vorschlagen', neu)] }, { teile: [ruf('vorschlagen', neu)] }] });
    await expect(frag(daten())).rejects.toThrow('nicht eindeutig gefunden');
    google({ [A]: [{ teile: [ruf('vorschlagen', neu)] }, { teile: [ruf('notiz_lesen', { titel: N })] }, { teile: [ruf('vorschlagen', neu)] }] });
    expect(extractActions(await frag(daten())).actions!.notizAenderungen[0]).toMatchObject({ text: 'Rezept\nneu', bezug: { id: notiz.id, stand: 'S1' } });
  });

  it('die Notiz, an der der Chat hängt, gilt als gelesen — auch ohne Überblick', async () => {
    google({ [A]: [{ teile: [ruf('vorschlagen', { notizAenderungen: [{ handle: N, text: 'Rezept\nneu' }] })] }] });
    expect(extractActions(await frag(null, { aenderbar: { notes: [notiz] } })).actions!.notizAenderungen).toHaveLength(1);
  });

  it('beanstandet, was in einer Notiz so nicht steht, und den Eingang als Ziel', () => {
    const roh = { notizAenderungen: [{ handle: N, ersetzen: [{ alt: '300 g', neu: '1' }], punkte_abhaken: ['Milch'] }], listenAenderungen: [{ name: 'Erinnerungen', papierkorb: true }, { name: 'Garten', neuer_name: 'G' }] };
    const m = pruefeVorschlag(roh, leseVorschlag(roh), { tasks: [], lists: daten().lists, notes: [notiz] }).join(' ');
    expect(m).toContain('„300 g“ steht so nicht');
    expect(m).toContain('„Milch“ gibt es');
    expect(m).toContain('Eingang');
    expect(m).toContain('„Garten“ gibt es nicht');
  });

  it('sagt, welches Feld zu welchem Kürzel gehört', () => {
    const roh = { aenderungen: [{ handle: T, datum: '2026-07-30' }, { handle: N, titel: 'x' }] };
    const m = pruefeVorschlag(roh, leseVorschlag(roh), { tasks: [], lists: null }).join(' ');
    expect(m).toContain('terminAenderungen');
    expect(m).toContain('notizAenderungen');
  });

  it('liest „entfernen“ und null gleich, und wirft leere Änderungen weg', () => {
    const a = leseVorschlag({
      terminAenderungen: [{ handle: T, entfernen: ['ort', 'notiz'] }, { handle: 'T-leer00' }],
      notizAenderungen: [{ handle: N, liste: null }, { handle: N, anhaengen: 'a' }, { handle: N, anhaengen: 'b' }],
      listenAenderungen: [{ name: 'Umzug', entfernen: ['deadline'] }, { name: 'Umzug' }],
    })!;
    expect(a.terminAenderungen).toHaveLength(1);
    expect(a.terminAenderungen[0]).toMatchObject({ ort: null, notiz_neu: null });
    expect(a.notizAenderungen).toHaveLength(1);
    expect(a.notizAenderungen[0]).toMatchObject({ liste: null, anhaengen: 'a\nb' });
    expect(a.listenAenderungen).toEqual([expect.objectContaining({ deadline: null })]);
  });

  it('eine bloß genannte, bekannte Person ist keine Änderung', async () => {
    google({ [A]: [{ teile: [text('Gut.'), ruf('vorschlagen', { personen: [{ name: 'anna' }] })] }] });
    expect(extractActions(await frag(daten())).actions).toBeNull();
  });

  it('ein Vorschlag als Textblock (Modell ohne Werkzeuge) bekommt ebenso sein Ziel', async () => {
    const block = '```stoa-aktionen\n' + JSON.stringify({ terminAenderungen: [{ handle: T, titel: 'Neu' }] }) + '\n```';
    google({ [A]: [{ teile: [text(`Gern.\n\n${block}`)] }] });
    const { clean, actions } = extractActions(await frag(daten()));
    expect(clean).toBe('Gern.');
    expect(actions!.terminAenderungen[0].bezug!.id).toBe('z1');
  });

  it('eine Karte aus der Zeit davor bleibt lesbar', () => {
    const { actions } = extractActions('Hier.\n\n```stoa-aktionen\n{"aufgaben":[{"titel":"A"}],"aenderungen":[]}\n```');
    expect(actions).toMatchObject({ terminAenderungen: [], notizAenderungen: [], listenAenderungen: [], personen: [] });
  });

  it('Braindump und Sprechen ändern nichts Bestehendes', async () => {
    google({ [A]: [{ teile: [text(JSON.stringify({ aufgaben: [{ titel: 'A' }], terminAenderungen: [{ handle: T, absagen: true }] }))] }] });
    const { actions } = await erfasse('k', 'A', null, { listen: [] });
    expect(actions!.aufgaben).toHaveLength(1);
    expect(actions!.terminAenderungen).toEqual([]);
  });
});

describe('Haushaltsbuch', () => {
  const kategorien = KATEGORIEN_VORGABE;
  const b = (o: Partial<Buchung> = {}): Buchung => ({
    id: 'b111111', betrag: 80000, art: 'aus', titel: 'Miete', kategorie: 'wohnen', datum: '2026-01-01', rrule: 'monthly', bis: null, ausnahmen: {}, notiz: null, personId: null, listId: null, taskId: null, createdAt: '', deletedAt: null, ...o,
  });
  const haushalt = { kategorien, buchungen: [b()] };
  const daten = (o: Partial<ToolData> = {}): ToolData => ({ today: '2026-07-27', tasks: [], lists: [], notes: [], ...o });
  const frag = (d: ToolData | null, extra: Parameters<typeof askAssistant>[4] = {}) => askAssistant('k', [msg('user', 'mach', '1')], 'Überblick', null, { toolData: d, ...extra });
  const [A] = MODEL_CHAIN;
  beforeEach(() => vergissModelle());
  afterAll(() => setzeFetch(null));

  it('ausgeschaltet kommt es nirgends vor — weder Regel noch Feld noch Werkzeug', () => {
    const aus = JSON.stringify([buildRequestBody({ messages: [msg('user', 'x', '1')], context: null, nachsehen: true }), buildRequestBody({ messages: [msg('user', 'x', '1')], context: null, mode: 'erfassen' })]);
    expect(aus).not.toMatch(/HAUSHALTSBUCH|buchungen|haushalt_ansehen/);
    const an = buildRequestBody({ messages: [msg('user', 'x', '1')], context: null, nachsehen: true, kategorien });
    expect(JSON.stringify(an)).toMatch(/HAUSHALTSBUCH.*buchungAenderungen.*Lebensmittel.*haushalt_ansehen/s);
    const erfassen = JSON.stringify(buildRequestBody({ messages: [msg('user', 'x', '1')], context: null, mode: 'erfassen', kategorien }));
    expect(erfassen).toContain('buchungen');
    expect(erfassen).not.toContain('buchungAenderungen');
  });

  it('liest Beträge, wie Modelle sie schreiben, und übersteht den Weg durch den Verlauf', () => {
    const a = leseVorschlag({ buchungen: [{ titel: 'A', betrag: 12.5, art: 'ausgabe' }, { titel: 'B', betrag: '1.234,50 €', art: 'einnahme' }, { titel: 'C', betrag: 0 }, { titel: 'D', betrag: -3 }] })!;
    expect(a.buchungen.map((x) => [x.titel, x.betrag, x.art])).toEqual([['A', 12.5, 'ausgabe'], ['B', 1234.5, 'einnahme']]);
    expect(extractActions(mitAktionen('Hier.', a)).actions).toEqual(JSON.parse(JSON.stringify(a)));
  });

  it('ein Eintrag ohne Betrag geht zurück ans Modell, die Kategorie steht danach auf der Karte', async () => {
    const an = google({ [A]: [{ teile: [ruf('vorschlagen', { buchungen: [{ titel: 'Billa', art: 'ausgabe' }] })] }, { teile: [ruf('vorschlagen', { buchungen: [{ titel: 'Billa', betrag: 12.5, art: 'ausgabe' }] })] }] });
    expect(extractActions(await frag(daten({ haushalt }))).actions?.buchungen).toEqual([{ titel: 'Billa', betrag: 12.5, art: 'ausgabe', kategorie: 'Lebensmittel' }]);
    expect(JSON.stringify(an[1].body.contents.at(-1))).toContain('keinen gültigen Betrag');
  });

  it('eine Änderung trägt den Eintrag, den sie meint; ein falscher Tag wird beanstandet', async () => {
    const karte = (nur_am: string) => ({ teile: [ruf('vorschlagen', { buchungAenderungen: [{ handle: 'B-111111', nur_am, betrag: 900 }] })] });
    const an = google({ [A]: [karte('2026-08-02'), karte('2026-08-01')] });
    expect(extractActions(await frag(daten({ haushalt }))).actions?.buchungAenderungen).toEqual([{ handle: 'B-111111', bezug: { id: 'b111111', titel: 'Miete', serie: true }, nur_am: '2026-08-01', betrag: 900 }]);
    expect(JSON.stringify(an[1].body.contents.at(-1))).toContain('kein Mal');
  });

  it('schlägt ohne Haushaltsbuch keinen Eintrag vor, auch wenn das Modell einen schickt', async () => {
    google({ [A]: [{ teile: [text('Ok.'), ruf('vorschlagen', { buchungen: [{ titel: 'x', betrag: 1, art: 'ausgabe' }], notizen: ['m'] })] }] });
    expect(extractActions(await frag(daten())).actions).toMatchObject({ buchungen: [], notizen: [{ text: 'm' }] });
  });

  it('ohne Überblick gehen Einträge trotzdem, und das Werkzeug antwortet mit Summen', async () => {
    google({ [A]: [{ teile: [ruf('vorschlagen', { buchungen: [{ titel: 'Billa', betrag: 3, art: 'ausgabe' }] })] }] });
    expect(extractActions(await frag(null, { haushalt })).actions?.buchungen).toHaveLength(1);
    expect(await runAssistantTool({ name: 'haushalt_ansehen', args: { von: '2026-01-01', bis: '2026-03-31' } } as never, daten({ haushalt }))).toContain('3 Einträge: Einnahmen 0 €, Ausgaben 2.400 €');
    expect(await runAssistantTool({ name: 'haushalt_ansehen', args: {} } as never, daten())).toContain('ausgeschaltet');
  });

  it('Erfassen kann einen Zettel nur aus Ausgaben', async () => {
    google({ [A]: [{ teile: [text(JSON.stringify({ buchungen: [{ titel: 'Billa', betrag: 3, art: 'ausgabe' }], buchungAenderungen: [{ handle: 'B-111111', betrag: 1 }] }))] }] });
    const { actions } = await erfasse('k', 'Billa 3 Euro', null, { listen: [], haushalt });
    expect([actions?.buchungen.length, actions?.buchungAenderungen.length]).toEqual([1, 0]);
  });

  it('Geburtstage stehen bei den Personen und lassen sich vorschlagen', () => {
    const people = [{ id: 'p', name: 'Anna', geburtstag: '1990-05-12' }] as Person[];
    expect(buildAppContext({ events: [], tasks: [], lists: [], notes: [], people, today: '2026-07-27' })).toContain('Anna (Geburtstag 12.5.1990)');
    expect(leseVorschlag({ personen: [{ name: 'Anna', geburtstag: '12.5.' }, { name: 'Max', geburtstag: 'bald' }] })?.personen).toMatchObject([{ geburtstag: '--05-12' }, { geburtstag: undefined }]);
  });
});
