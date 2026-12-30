// applyActions.test.ts — die Reihenfolge und die Schutzregeln des Anwendens.
// Diese Datei hält genau die Fehler fest, die vorher dreimal repariert werden
// mussten, weil die Schleife dreimal kopiert war.
import { applyAssistantActions, type ApplyDeps, type UndoDeps, undoAppliedActions } from './applyActions';
import type { AssistantAction } from './assistant';
import type { Buchung, List, NeueBuchung, Note, NoteFolder, Person, Task } from '@/data/types';
import { KATEGORIEN_VORGABE } from '@/lib/haushalt';
import type { DeviceEvent, EventDraft } from '@/lib/deviceCalendar';

const leer: AssistantAction = { aufgaben: [], termine: [], listen: [], aenderungen: [], terminAenderungen: [], notizAenderungen: [], listenAenderungen: [], personen: [], ordner: [], ordnerAenderungen: [], tagAenderungen: [], checkliste: [], notizen: [], buchungen: [], buchungAenderungen: [] };

function list(id: string, name: string): List {
  return { id, name, icon: 'inbox', color: '#2B5FA6', goal: null, deadline: null, sort: 0, createdAt: '2026-07-01T08:00:00.000Z' };
}
function task(id: string, title: string, over: Partial<Task> = {}): Task {
  return {
    id, listId: 'default', title, note: null, dueDate: null, dueTime: null, rrule: null, flagged: false,
    eventId: null, completedAt: null, notificationId: null, tags: [], subtasks: [],
    createdAt: '2026-07-01T08:00:00.000Z', sort: 1, ...over,
  };
}

/** Aufzeichnende Attrappen — so lässt sich die REIHENFOLGE prüfen, nicht nur das Ergebnis. */
function deps(over: Partial<ApplyDeps> = {}) {
  const log: string[] = [];
  const createdTasks: Parameters<ApplyDeps['createTask']>[0][] = [];
  const patches: { id: string; patch: Partial<Omit<Task, 'id'>> }[] = [];
  const base: ApplyDeps = {
    bestand: {
      findeTermin: async () => null,
      updateTermin: async (ev, d) => log.push(`termin-neu:${ev.id}:${d.title}`),
      entferneTermin: async (ev) => {
        log.push(`termin-weg:${ev.id}`);
        return async () => void log.push(`termin-wieder:${ev.id}`);
      },
      dabei: async () => [],
      unlinkEventPerson: async (e, p) => log.push(`ohne:${e}:${p}`),
      erinnern: (e, w) => {
        log.push(`erinnern:${e}:${w}`);
        return undefined;
      },
      getNote: async () => null,
      updateNote: async (id, patch) => log.push(`notiz-neu:${id}:${JSON.stringify(patch)}`),
      updateList: async (id, patch) => log.push(`liste-neu:${id}:${JSON.stringify(patch)}`),
      trashList: async (id) => {
        log.push(`liste-weg:${id}`);
        return async () => void log.push(`liste-wieder:${id}`);
      },
      updatePerson: async (id, patch) => log.push(`person-neu:${id}:${JSON.stringify(patch)}`),
      removePerson: async (id) => log.push(`person-weg:${id}`),
      createFolder: async (o) => {
        log.push(`ordner:${o.name}:${o.parentId}${o.tags ? `:${o.tags.join('+')}` : ''}`);
        return { id: `o-${o.name}` };
      },
      updateFolder: async (id, patch) => log.push(`ordner-neu:${id}:${JSON.stringify(patch)}`),
      deleteFolder: async (id, mit) => {
        log.push(`ordner-weg:${id}:${mit}`);
        return async () => void log.push(`ordner-wieder:${id}`);
      },
      tagAendern: async (tag, neu) => {
        log.push(`tag:${tag}:${neu}`);
        return async () => void log.push(`tag-wieder:${tag}`);
      },
    },
    lists: [list('default', 'Erinnerungen')],
    tasks: [],
    today: '2026-07-27',
    createList: async (input) => {
      log.push(`liste:${input.name}`);
      return list(`neu-${input.name}`, input.name);
    },
    createTask: async (input) => {
      log.push(`aufgabe:${input.title}`);
      createdTasks.push(input);
      return { id: `t-${input.title}` };
    },
    createNote: async ({ body }) => {
      log.push(`notiz:${body.slice(0, 12)}`);
      return { id: `n-${body.slice(0, 6)}` };
    },
    updateTask: async (id, patch) => {
      log.push(`update:${id}`);
      patches.push({ id, patch });
    },
    completeTask: async (t) => log.push(`erledigt:${t.id}`),
    trashTask: async (id) => log.push(`papierkorb:${id}`),
    createEvents: async (t) => {
      log.push(`termine:${t.length}`);
      // Wie am Gerät: je Termin eine ID, in derselben Reihenfolge.
      return t.map((_, i) => `ev-${i}`);
    },
    linkEventPerson: async (eventId, personId) => {
      log.push(`termin-person:${eventId}:${personId}`);
    },
    createPerson: async (input) => {
      log.push(`person:${input.name}`);
      return { id: `p-${input.name}`, name: input.name, note: null, sort: 0, createdAt: '2026-07-27T09:00:00.000Z' };
    },
    colorAt: () => '#2B5FA6',
    ...over,
  };
  return { deps: base, log, createdTasks, patches };
}

const zurueck = (d: ReturnType<typeof deps>): UndoDeps => ({
  trashTask: async (id) => void d.log.push(`papierkorb:${id}`),
  restoreTask: async () => {},
  updateTask: async () => {},
  trashNote: async () => {},
  trashList: async () => {},
});

function person(id: string, name: string): Person {
  return { id, name, note: null, sort: 0, createdAt: '2026-07-01T08:00:00.000Z' };
}

describe('applyAssistantActions', () => {
  it('legt Projekte VOR den Aufgaben an — sonst landet die Aufgabe im Eingang', async () => {
    const d = deps();
    await applyAssistantActions(
      { ...leer, listen: [{ name: 'Umzug' }], aufgaben: [{ titel: 'Kaution', liste: 'Umzug' }] },
      d.deps,
    );
    expect(d.log).toEqual(['liste:Umzug', 'aufgabe:Kaution']);
    expect(d.createdTasks[0].listId).toBe('neu-Umzug');
  });

  it('verwendet eine bereits vorhandene Liste wieder, statt sie zu verdoppeln', async () => {
    const d = deps({ lists: [list('default', 'Erinnerungen'), list('p1', 'Umzug')] });
    const res = await applyAssistantActions(
      { ...leer, listen: [{ name: 'umzug' }], aufgaben: [{ titel: 'Kaution', liste: 'Umzug' }] },
      d.deps,
    );
    expect(d.log).toEqual(['aufgabe:Kaution']); // KEIN createList
    expect(res.projekte).toBe(0);
    expect(d.createdTasks[0].listId).toBe('p1');
  });

  it('ändert Bestehendes VOR dem Anlegen — ein Handle darf nie eine frische Aufgabe treffen', async () => {
    const d = deps({ tasks: [task('aaaa111111', 'Alt')] });
    await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: '111111', titel: 'Neu benannt' }], aufgaben: [{ titel: 'Frisch' }] },
      d.deps,
    );
    expect(d.log).toEqual(['update:aaaa111111', 'aufgabe:Frisch']);
  });

  it('verankert eine Wiederholung ohne Datum auf heute', async () => {
    const d = deps();
    await applyAssistantActions({ ...leer, aufgaben: [{ titel: 'Müll', wiederholung: 'weekly' }] }, d.deps);
    expect(d.createdTasks[0].dueDate).toBe('2026-07-27');
    expect(d.createdTasks[0].rrule).toBe('weekly');
  });

  it('hakt NACH dem Ändern ab, damit die Wiederholung vom neuen Datum aus weiterläuft', async () => {
    const d = deps({ tasks: [task('bbbb222222', 'Müll', { rrule: 'weekly', dueDate: '2026-07-20' })] });
    await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: '222222', datum: '2026-07-28', erledigt: true }] },
      d.deps,
    );
    expect(d.log).toEqual(['update:bbbb222222', 'erledigt:bbbb222222']);
  });

  it('fasst bei unbekanntem oder mehrdeutigem Handle NICHTS an', async () => {
    const d = deps({ tasks: [task('aaaa111111', 'A'), task('bbbb111111', 'B')] });
    const res = await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: '111111', erledigt: true }, { handle: 'ZZZZZZ', erledigt: true }] },
      d.deps,
    );
    expect(d.log).toEqual([]);
    expect(res.aenderungen).toBe(0);
  });

  it('legt nur in den Papierkorb, nie endgültig', async () => {
    const d = deps({ tasks: [task('cccc333333', 'Weg')] });
    await applyAssistantActions({ ...leer, aenderungen: [{ handle: '333333', papierkorb: true }] }, d.deps);
    expect(d.log).toEqual(['papierkorb:cccc333333']);
  });

  it('zählt ehrlich, was tatsächlich passiert ist', async () => {
    const d = deps({ tasks: [task('dddd444444', 'X')] });
    const res = await applyAssistantActions(
      {
        ...leer,
        listen: [{ name: 'Projekt' }],
        aenderungen: [{ handle: '444444', datum: '2026-08-01' }],
        aufgaben: [{ titel: 'A' }, { titel: 'B' }],
        notizen: [{ text: 'Ein Gedanke' }],
        termine: [{ titel: 'Zahnarzt', datum: '2026-08-03' }],
      },
      d.deps,
    );
    expect(res).toMatchObject({ projekte: 1, aufgaben: 2, notizen: 1, termine: 1, aenderungen: 1 });
  });
});

describe('Fehler werden nicht verschluckt', () => {
  // Die Bildschirme fangen sie ab und zeigen sie an. Würde applyAssistantActions
  // still weiterlaufen, sähe der Nutzer eine Erfolgsmeldung für Dinge, die es
  // nicht gibt — genau das war beim kaputten SQL acht Releases lang der Fall,
  // nur ohne jede Meldung.
  it('eine scheiternde Mutation lässt den ganzen Aufruf scheitern', async () => {
    const kaputt = deps({
      createTask: () => Promise.reject(new Error('tasks has 20 columns but 21 values were supplied')),
    });
    await expect(
      applyAssistantActions({ ...leer, aufgaben: [{ titel: 'Keller aufräumen' }] }, kaputt.deps),
    ).rejects.toThrow('21 values');
  });
});

describe('Rückgängig für „Übernehmen"', () => {
  it('merkt sich neu Angelegtes — Aufgaben, Notizen, Projekte', async () => {
    const res = await applyAssistantActions(
      { ...leer, listen: [{ name: 'Umzug' }], aufgaben: [{ titel: 'Kartons' }], notizen: [{ text: 'Ein Gedanke' }] },
      deps().deps,
    );
    expect(res.rueckgaengig.aufgaben).toEqual(['t-Kartons']);
    expect(res.rueckgaengig.notizen).toEqual(['n-Ein Ge']);
    expect(res.rueckgaengig.listen).toEqual(['neu-Umzug']);
  });

  it('räumt eine WIEDERVERWENDETE Liste nicht weg', async () => {
    // „Erinnerungen" gibt es schon — das Modell schlägt sie trotzdem vor.
    const res = await applyAssistantActions({ ...leer, listen: [{ name: 'Erinnerungen' }] }, deps().deps);
    expect(res.projekte).toBe(0);
    expect(res.rueckgaengig.listen).toEqual([]);
  });

  it('merkt bei Änderungen NUR die angefassten Felder', async () => {
    const t: Task = {
      id: 'a1', listId: 'default', title: 'Zahnarzt', note: 'wichtig', dueDate: '2026-07-27', dueTime: '10:00',
      rrule: null, startDate: null, expiresOn: null, evening: false, flagged: false, eventId: null,
      completedAt: null, notificationId: null, tags: [], subtasks: [], createdAt: '', sort: 0,
    };
    const d = deps({ tasks: [t] });
    const res = await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: 'a1', datum: '2026-08-01' }] },
      d.deps,
    );
    const [erste] = res.rueckgaengig.aenderungen;
    expect(erste.id).toBe('a1');
    expect(erste.vorher).toEqual({ dueDate: '2026-07-27' });
    // Die Notiz wurde nie angefasst und darf beim Zurücknehmen nicht auftauchen.
    expect(Object.keys(erste.vorher)).not.toContain('note');
  });

  it('nimmt in umgekehrter Reihenfolge zurück: erst Inhalt, zuletzt das Projekt', async () => {
    const log: string[] = [];
    const rueck: UndoDeps = {
      trashTask: async (id) => void log.push(`aufgabe-weg:${id}`),
      restoreTask: async (id) => void log.push(`zurück:${id}`),
      updateTask: async (id, patch) => void log.push(`update:${id}:${JSON.stringify(patch)}`),
      trashNote: async (id) => void log.push(`notiz-weg:${id}`),
      trashList: async (id) => void log.push(`liste-weg:${id}`),
    };
    const hinweise = await undoAppliedActions(
      {
        aufgaben: ['t1'],
        notizen: ['n1'],
        listen: ['l1'],
        aenderungen: [{ id: 'a1', vorher: {} }],
        entsorgt: ['e1'],
        abgehakt: [{ id: 'h1', completedAt: null, dueDate: '2026-07-27', serienTag: null, subtasks: [], waiting: false, waitingFor: null }],
        schritte: [async () => void log.push('zuerst angewendet'), async () => 'zuletzt angewendet', async () => void log.push('Termin')],
      },
      rueck,
    );
    expect(hinweise).toEqual(['zuletzt angewendet']);
    expect(log).toEqual([
      'Termin',
      'zuerst angewendet',
      'aufgabe-weg:t1',
      'notiz-weg:n1',
      // Beide Felder zurueck — nicht nur completedAt.
      'update:h1:{"completedAt":null,"dueDate":"2026-07-27","serienTag":null,"subtasks":[],"waiting":false,"waitingFor":null}',
      'zurück:e1',
      'update:a1:{}',
      'liste-weg:l1',
    ]);
  });
});

describe('Rückgängig eines Abhakens bei WIEDERHOLUNG', () => {
  // Abhaken ist bei einer Wiederholung ein Datums-Sprung, kein `completedAt`.
  // Wer nur `completedAt` zuruecksetzt, laesst die Aufgabe eine Woche in der
  // Zukunft stehen — und genau das tat die erste Fassung (`reopenTask`).
  const woechentlich: Task = {
    id: 'w1', listId: 'default', title: 'Müll rausbringen', note: null,
    dueDate: '2026-07-27', dueTime: null, rrule: 'weekly', startDate: null, expiresOn: null,
    evening: false, flagged: false, eventId: null, completedAt: null, notificationId: null,
    tags: [], subtasks: [], createdAt: '', sort: 0,
  };

  it('merkt sich Datum UND completedAt, nicht nur die id', async () => {
    const d = deps({ tasks: [woechentlich] });
    const res = await applyAssistantActions({ ...leer, aenderungen: [{ handle: 'w1', erledigt: true }] }, d.deps);
    expect(res.rueckgaengig.abgehakt).toEqual([{ id: 'w1', completedAt: null, dueDate: '2026-07-27', serienTag: null, subtasks: [], waiting: false, waitingFor: null }]);
  });

  it('nimmt beim Zurücknehmen BEIDE Felder zurück', async () => {
    const gesetzt: { id: string; patch: Partial<Omit<Task, 'id'>> }[] = [];
    await undoAppliedActions(
      { aufgaben: [], notizen: [], listen: [], aenderungen: [], entsorgt: [], abgehakt: [{ id: 'w1', completedAt: null, dueDate: '2026-07-27', serienTag: null, subtasks: [], waiting: false, waitingFor: null }], schritte: [] },
      {
        trashTask: async () => {},
        restoreTask: async () => {},
        updateTask: async (id, patch) => void gesetzt.push({ id, patch }),
        trashNote: async () => {},
        trashList: async () => {},
      },
    );
    expect(gesetzt).toEqual([{ id: 'w1', patch: { completedAt: null, dueDate: '2026-07-27', serienTag: null, subtasks: [], waiting: false, waitingFor: null } }]);
  });

  it('bei einer Änderung MIT Abhaken zählt der Stand nach dem Patch', async () => {
    const d = deps({ tasks: [woechentlich] });
    const res = await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: 'w1', datum: '2026-08-03', erledigt: true }] },
      d.deps,
    );
    // Abgehakt wird `{ ...t, ...patch }` — also mit dem NEUEN Datum.
    expect(res.rueckgaengig.abgehakt).toEqual([{ id: 'w1', completedAt: null, dueDate: '2026-08-03', serienTag: '2026-07-27', subtasks: [], waiting: false, waitingFor: null }]);
    // Und die Änderung selbst kennt weiterhin das alte Datum.
    expect(res.rueckgaengig.aenderungen).toEqual([{ id: 'w1', vorher: { dueDate: '2026-07-27', serienTag: null } }]);
  });
});

describe('Warten auf und Personen', () => {
  it('legt eine wartende Aufgabe mit Text an', async () => {
    const d = deps();
    await applyAssistantActions(
      { ...leer, aufgaben: [{ titel: 'Dach reparieren', wartet_auf: 'Angebot' }] },
      d.deps,
    );
    expect(d.createdTasks[0].waiting).toBe(true);
    expect(d.createdTasks[0].waitingFor).toBe('Angebot');
  });

  it('lässt eine gewöhnliche Aufgabe NICHT warten', async () => {
    const d = deps();
    await applyAssistantActions({ ...leer, aufgaben: [{ titel: 'Milch kaufen' }] }, d.deps);
    expect(d.createdTasks[0].waiting).toBe(false);
    expect(d.createdTasks[0].waitingFor).toBeNull();
    expect(d.createdTasks[0].personId).toBeNull();
  });

  it('findet eine vorhandene Person, statt sie zu verdoppeln — Groß/Klein egal', async () => {
    const d = deps({ people: [person('p1', 'Anna')] });
    await applyAssistantActions({ ...leer, aufgaben: [{ titel: 'Urlaub klären', person: 'anna' }] }, d.deps);
    expect(d.log).toEqual(['aufgabe:Urlaub klären']); // KEIN createPerson
    expect(d.createdTasks[0].personId).toBe('p1');
  });

  it('legt eine unbekannte Person an — aber nur EINMAL pro Durchgang', async () => {
    const d = deps();
    await applyAssistantActions(
      {
        ...leer,
        aufgaben: [
          { titel: 'Fotos schicken', person: 'Papa' },
          { titel: 'Anrufen', person: ' papa ' },
        ],
      },
      d.deps,
    );
    expect(d.log.filter((x) => x.startsWith('person:'))).toEqual(['person:Papa']);
    expect(d.createdTasks[0].personId).toBe('p-Papa');
    expect(d.createdTasks[1].personId).toBe('p-Papa');
  });

  it('ignoriert „person" still, wenn der Aufrufer gar keine Personen führt', async () => {
    const d = deps({ createPerson: undefined });
    await applyAssistantActions({ ...leer, aufgaben: [{ titel: 'X', person: 'Anna' }] }, d.deps);
    expect(d.createdTasks[0].personId).toBeNull();
  });

  it('setzt und beendet das Warten über eine Änderung', async () => {
    const bestehend = task('abc123', 'Angebot einholen', { waiting: true, waitingFor: 'Dachdecker' });
    const d = deps({ tasks: [bestehend] });
    await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: 'abc123'.slice(-6), wartet_auf: null }] },
      d.deps,
    );
    expect(d.patches[0].patch.waiting).toBe(false);
    // Der Text muss MIT weg — sonst bliebe eine Fußnote ohne Zustand.
    expect(d.patches[0].patch.waitingFor).toBeNull();
  });

  it('nimmt eine Änderung, die NUR das Warten betrifft, überhaupt an', async () => {
    const bestehend = task('abc123', 'Rückruf');
    const d = deps({ tasks: [bestehend] });
    const res = await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: 'abc123'.slice(-6), wartet_auf: 'Rückruf vom Amt' }] },
      d.deps,
    );
    expect(res.aenderungen).toBe(1);
    expect(d.patches[0].patch).toEqual({ waiting: true, waitingFor: 'Rückruf vom Amt' });
  });

  it('löst die Person über eine Änderung wieder', async () => {
    const bestehend = task('abc123', 'Urlaub', { personId: 'p1' });
    const d = deps({ tasks: [bestehend], people: [person('p1', 'Anna')] });
    await applyAssistantActions({ ...leer, aenderungen: [{ handle: 'abc123'.slice(-6), person: null }] }, d.deps);
    expect(d.patches[0].patch.personId).toBeNull();
  });

  it('macht das Anlegen einer Person NICHT rückgängig — sie ist kein Vorschlag', async () => {
    const d = deps();
    const res = await applyAssistantActions({ ...leer, aufgaben: [{ titel: 'X', person: 'Neu' }] }, d.deps);
    // Nur die Aufgabe steht im Rückgängig-Block, die Person bleibt.
    expect(res.rueckgaengig.aufgaben).toEqual(['t-X']);
    expect(JSON.stringify(res.rueckgaengig)).not.toContain('p-Neu');
  });
});

describe('Personen an Terminen', () => {
  it('hängt die Personen an den RICHTIGEN Termin — die Reihenfolge ist die Zuordnung', async () => {
    const d = deps();
    await applyAssistantActions(
      {
        ...leer,
        termine: [
          { titel: 'Abendessen', datum: '2026-08-05', personen: ['Anna'] },
          { titel: 'Übergabe', datum: '2026-08-06', personen: ['Herr Brandt', 'Anna'] },
        ],
      },
      d.deps,
    );
    expect(d.log.filter((x) => x.startsWith('termin-person:'))).toEqual([
      'termin-person:ev-0:p-Anna',
      'termin-person:ev-1:p-Herr Brandt',
      'termin-person:ev-1:p-Anna',
    ]);
  });

  it('überspringt einen Termin, der gar nicht angelegt wurde (kein Kalenderzugriff)', async () => {
    const d = deps({ createEvents: async () => [null] });
    const res = await applyAssistantActions(
      { ...leer, termine: [{ titel: 'Abendessen', datum: '2026-08-05', personen: ['Anna'] }] },
      d.deps,
    );
    expect(res.termine).toBe(0);
    expect(d.log.filter((x) => x.startsWith('termin-person:'))).toEqual([]);
    // Und es wird auch keine Person auf Vorrat angelegt.
    expect(d.log.filter((x) => x.startsWith('person:'))).toEqual([]);
  });

  it('legt eine Person nur EINMAL an, auch wenn sie an zwei Terminen steht', async () => {
    const d = deps();
    await applyAssistantActions(
      {
        ...leer,
        termine: [
          { titel: 'A', datum: '2026-08-05', personen: ['Anna'] },
          { titel: 'B', datum: '2026-08-06', personen: ['anna'] },
        ],
      },
      d.deps,
    );
    expect(d.log.filter((x) => x.startsWith('person:'))).toEqual(['person:Anna']);
  });

  it('lässt „personen" folgenlos, wenn der Aufrufer nicht verknüpfen kann', async () => {
    const d = deps({ linkEventPerson: undefined });
    const res = await applyAssistantActions(
      { ...leer, termine: [{ titel: 'A', datum: '2026-08-05', personen: ['Anna'] }] },
      d.deps,
    );
    expect(res.termine).toBe(1);
    expect(d.log.filter((x) => x.startsWith('termin-person:'))).toEqual([]);
  });
});

describe('Änderungen: Wiederholung, Notiz und Schritte', () => {
  const alt = task('aaaaaaaa111111', 'Garten', {
    note: 'Schlüssel bei Papa',
    subtasks: [{ id: 's1', title: 'Rasen', done: true }],
  });

  it('hängt an, statt zu überschreiben — und nimmt genau das wieder zurück', async () => {
    const d = deps({ tasks: [alt] });
    const res = await applyAssistantActions({ ...leer, aenderungen: [{ handle: '111111', notiz: 'Handschuhe mit', schritte: ['Hecke'] }] }, d.deps);
    const patch = d.patches[0].patch;
    expect(patch.note).toBe('Schlüssel bei Papa\nHandschuhe mit');
    expect(patch.subtasks?.map((s) => [s.title, s.done])).toEqual([['Rasen', true], ['Hecke', false]]);
    expect(res.rueckgaengig.aenderungen).toEqual([{ id: alt.id, vorher: { note: alt.note, subtasks: alt.subtasks } }]);
  });

  it('eine neue Wiederholung bekommt ein Datum, sonst liefe sie nie an', async () => {
    const d = deps({ tasks: [alt] });
    await applyAssistantActions({ ...leer, aenderungen: [{ handle: '111111', wiederholung: 'weekly' }] }, d.deps);
    expect(d.patches[0].patch).toMatchObject({ rrule: 'weekly', dueDate: '2026-07-27' });
  });

  it('beendet eine Wiederholung und lässt das Datum stehen', async () => {
    const d = deps({ tasks: [{ ...alt, rrule: 'weekly', dueDate: '2026-08-01' }] });
    await applyAssistantActions({ ...leer, aenderungen: [{ handle: '111111', wiederholung: null }] }, d.deps);
    expect(d.patches[0].patch).toEqual({ rrule: null, rruleUntil: null });
  });
});

describe('Bestehendes ändern — Termine, Notizen, Listen, Personen', () => {
  const termin = { key: 'e1', id: 'e1', title: 'Zahnarzt', notes: null, location: 'Wien', allDay: false, start: new Date(2026, 6, 28, 15), end: new Date(2026, 6, 28, 16), recurring: false } as unknown as DeviceEvent;
  const bezug = { key: 'e1', id: 'e1', titel: 'Zahnarzt', start: termin.start.toISOString(), ende: termin.end.toISOString(), ganztags: false };
  const notiz = (body: string, x: Partial<Note> = {}) => ({ id: 'n1', body, deletedAt: null, updatedAt: 'S1', pinned: false, listId: null, personId: null, eventId: null, ...x }) as Note;

  function mit(over: Partial<ApplyDeps['bestand']>, rest: Partial<ApplyDeps> = {}) {
    const d = deps(rest);
    d.deps.bestand = { ...d.deps.bestand, ...over };
    return d;
  }

  it('verschiebt einen Termin samt Personen und nimmt beides zurück', async () => {
    const staende: EventDraft[] = [];
    const d = mit({ findeTermin: async () => termin, updateTermin: async (_, x) => staende.push(x), dabei: async () => ['p1'] }, { people: [person('p1', 'Anna'), person('p2', 'Ben')] });
    const res = await applyAssistantActions({ ...leer, terminAenderungen: [{ handle: 'T-x', bezug, datum: '2026-07-30', personen: ['Anna', 'Ben'], personen_weg: ['anna', 'Unbekannt'] }] }, d.deps);
    expect(res.aenderungen).toBe(1);
    expect(staende[0].start).toEqual(new Date(2026, 6, 30, 15));
    expect(staende[0].end).toEqual(new Date(2026, 6, 30, 16));
    // Anna ist schon dabei: kein zweites Anhängen. Unbekannte entstehen dafür nicht.
    expect(d.log).toEqual(['termin-person:e1:p2', 'ohne:e1:p1']);
    await undoAppliedActions(res.rueckgaengig, zurueck(d));
    expect(staende[1]).toMatchObject({ start: termin.start, end: termin.end, title: 'Zahnarzt' });
    expect(d.log.slice(2)).toEqual(['termin-person:e1:p1', 'ohne:e1:p2']);
  });

  it('nur die Erinnerung: der Termin selbst bleibt unberührt, zurück geht es auch', async () => {
    const rufe: unknown[] = [];
    const d = mit({ findeTermin: async () => termin, updateTermin: async () => rufe.push('geschrieben'), erinnern: (e, w) => (rufe.push([e, w]), 15) });
    const r = await applyAssistantActions({ ...leer, terminAenderungen: [{ handle: 'T-1', bezug, erinnerung: 60 }] }, d.deps);
    expect(rufe).toEqual([[termin.id, 60]]);
    await undoAppliedActions(r.rueckgaengig, zurueck(d));
    expect(rufe.at(-1)).toEqual([termin.id, 15]);
  });

  it('sagt ab und legt beim Zurücknehmen wieder an', async () => {
    const d = mit({ findeTermin: async () => termin });
    const res = await applyAssistantActions({ ...leer, terminAenderungen: [{ handle: 'T-x', bezug, absagen: true }] }, d.deps);
    await undoAppliedActions(res.rueckgaengig, zurueck(d));
    expect(d.log).toEqual(['termin-weg:e1', 'termin-wieder:e1']);
  });

  it('auch neu angelegte Termine gehen beim Zurücknehmen wieder weg', async () => {
    const d = mit({ findeTermin: async (b) => ({ ...termin, id: b.id }) as DeviceEvent });
    const res = await applyAssistantActions({ ...leer, termine: [{ titel: 'Kino', datum: '2026-08-03', start: '20:00' }] }, d.deps);
    await undoAppliedActions(res.rueckgaengig, zurueck(d));
    expect(d.log).toEqual(['termine:1', 'termin-weg:ev-0']);
  });

  it('was es nicht mehr gibt, wird gesagt statt geraten', async () => {
    const res = await applyAssistantActions(
      { ...leer, terminAenderungen: [{ handle: 'T-x', bezug, absagen: true }], notizAenderungen: [{ handle: 'N-x', bezug: { id: 'n1', titel: 'Rezept', stand: 'S1' }, papierkorb: true }], listenAenderungen: [{ name: 'Weg', papierkorb: true }] },
      deps().deps,
    );
    expect(res.aenderungen).toBe(0);
    expect(res.uebersprungen).toHaveLength(3);
    expect(res.uebersprungen.join(' ')).toContain('Zahnarzt');
  });

  it('eine neu geschriebene Notiz überschreibt nichts, was inzwischen dazukam', async () => {
    const d = mit({ getNote: async () => notiz('Rezept\nneuer Satz', { updatedAt: 'S2' }) });
    const c = { handle: 'N-x', bezug: { id: 'n1', titel: 'Rezept', stand: 'S1' } };
    const res = await applyAssistantActions({ ...leer, notizAenderungen: [{ ...c, text: 'Rezept\nalles neu' }] }, d.deps);
    expect(d.log).toEqual([]);
    expect(res.uebersprungen[0]).toContain('inzwischen geändert');
    // Anhängen geht dagegen immer — auf dem Stand von jetzt.
    await applyAssistantActions({ ...leer, notizAenderungen: [{ ...c, anhaengen: 'Salz' }] }, d.deps);
    expect(d.log).toEqual(['notiz-neu:n1:{"body":"Rezept\\nneuer Satz\\nSalz"}']);
  });

  it('das Zurücknehmen einer Notiz lässt Neueres stehen und sagt es', async () => {
    let jetzt = notiz('Rezept');
    const d = mit({ getNote: async () => jetzt, updateNote: async (_, p) => (jetzt = { ...jetzt, ...p }) });
    const los = () => applyAssistantActions({ ...leer, notizAenderungen: [{ handle: 'N-x', bezug: { id: 'n1', titel: 'Rezept', stand: 'S1' }, anhaengen: 'Salz', angeheftet: true }] }, d.deps);
    let res = await los();
    expect(jetzt).toMatchObject({ body: 'Rezept\nSalz', pinned: true });
    expect(await undoAppliedActions(res.rueckgaengig, zurueck(d))).toEqual([]);
    expect(jetzt).toMatchObject({ body: 'Rezept', pinned: false });
    res = await los();
    jetzt = { ...jetzt, body: 'Rezept\nSalz\nPfeffer' };
    expect((await undoAppliedActions(res.rueckgaengig, zurueck(d)))[0]).toContain('neuen Text');
    expect(jetzt).toMatchObject({ body: 'Rezept\nSalz\nPfeffer', pinned: false });
  });

  it('Listen: umbenennen zuerst, wegräumen zuletzt', async () => {
    const d = deps({ lists: [list('default', 'Eingang'), list('u', 'Umzug'), list('g', 'Garten')], tasks: [task('aaaa111111', 'Kaution', { listId: 'g' })] });
    const res = await applyAssistantActions(
      { ...leer, listenAenderungen: [{ name: 'Umzug', neuer_name: 'Umzug Wien' }, { name: 'Garten', papierkorb: true }], aenderungen: [{ handle: '111111', liste: 'Umzug Wien' }] },
      d.deps,
    );
    expect(d.log).toEqual(['liste-neu:u:{"name":"Umzug Wien"}', 'update:aaaa111111', 'liste-weg:g']);
    expect(d.patches[0].patch.listId).toBe('u');
    await undoAppliedActions(res.rueckgaengig, zurueck(d));
    expect(d.log.slice(3)).toEqual(['liste-wieder:g', 'liste-neu:u:{"name":"Umzug"}']);
  });

  it('Personen: vorhandene ergänzen, neue anlegen und beim Zurücknehmen nur diese entfernen', async () => {
    const d = deps({ people: [{ ...person('p1', 'Anna'), note: 'Nachbarin' }] });
    const res = await applyAssistantActions({ ...leer, personen: [{ name: 'anna', telefon: '0660', notiz: 'mag Tee' }, { name: 'Ben' }], aufgaben: [{ titel: 'X', person: 'Ben' }] }, d.deps);
    expect(d.log).toEqual(['person-neu:p1:{"phone":"0660","note":"Nachbarin\\nmag Tee"}', 'person:Ben', 'aufgabe:X']);
    await undoAppliedActions(res.rueckgaengig, zurueck(d));
    expect(d.log.slice(3)).toEqual(['person-weg:p-Ben', 'person-neu:p1:{"phone":null,"note":"Nachbarin"}', 'papierkorb:t-X']);
  });

  it('Aufgaben: die feineren Felder, widerspruchsfrei', async () => {
    const t = task('aaaa111111', 'Garten', { dueDate: '2026-07-28', dueTime: '10:00', tags: ['alt'], completedAt: 'X', subtasks: [{ id: 's', title: 'Rasen', done: false }, { id: 'h', title: 'Hecke', done: false }] });
    const d = deps({ tasks: [t] });
    await applyAssistantActions(
      { ...leer, aenderungen: [{ handle: '111111', erledigt: false, abends: true, markiert: true, nicht_vor: '2026-08-01', tags: ['neu'], tags_weg: ['alt'], schritte_abhaken: ['rasen'], schritte_weg: ['Hecke'], notiz_neu: 'frisch', terminBezug: bezug, termin: 'T-x' }] },
      d.deps,
    );
    expect(d.patches[0].patch).toEqual({
      completedAt: null, evening: true, dueTime: null, flagged: true, startDate: '2026-08-01', dueDate: '2026-08-01',
      tags: ['neu'], subtasks: [{ id: 's', title: 'Rasen', done: true }], note: 'frisch', eventId: 'e1',
    });
  });

  it('eine Uhrzeit an einer Aufgabe ohne Datum meint heute', async () => {
    const d = deps({ tasks: [task('aaaa111111', 'A')] });
    await applyAssistantActions({ ...leer, aenderungen: [{ handle: '111111', zeit: '18:00' }] }, d.deps);
    expect(d.patches[0].patch).toEqual({ dueTime: '18:00', dueDate: '2026-07-27' });
  });

  it('scheitert ein Schritt, geht das schon Geschriebene zurück', async () => {
    const zurueckgegeben: string[] = [];
    const d = deps({
      createNote: () => Promise.reject(new Error('voll')),
      beiFehler: async (u) => void zurueckgegeben.push(...u.aufgaben),
    });
    await expect(applyAssistantActions({ ...leer, aufgaben: [{ titel: 'A' }], notizen: [{ text: 'n' }] }, d.deps)).rejects.toThrow('voll');
    expect(zurueckgegeben).toEqual(['t-A']);
  });

  it('Aufgaben hängen an einem neuen oder bestehenden Termin; der Ort, an dem man steht, zählt erst danach', async () => {
    const d = deps({ taskEventId: 'hier', tasks: [task('aaaa111111', 'Alt')] });
    await applyAssistantActions(
      {
        ...leer,
        termine: [{ titel: 'Kino', datum: '2026-08-01', marke: 'neu-1' }, { titel: 'Brunch', datum: '2026-08-02', marke: 'neu-2' }],
        aufgaben: [{ titel: 'Einkaufen', terminNeu: 'neu-2' }, { titel: 'Befund', terminBezug: bezug }, { titel: 'Frei' }, { titel: 'Abgewählt', terminNeu: 'neu-9' }],
        aenderungen: [{ handle: '111111', termin: 'Kino', terminNeu: 'neu-1' }],
      },
      d.deps,
    );
    expect(d.createdTasks.map((t) => t.eventId)).toEqual(['ev-1', 'e1', 'hier', 'hier']);
    expect(d.patches[0].patch).toEqual({ eventId: 'ev-0' });
  });
});

describe('Ordner und Tags', () => {
  const ordner = (id: string, name: string, parentId: string | null = null, smart: NoteFolder['smart'] = null): NoteFolder => ({ id, name, parentId, smart, sort: 0, createdAt: '' });

  it('legt Ordner vor den Notizen an, in der Reihenfolge, in der sie ineinander liegen', async () => {
    const wo: (string | undefined)[] = [];
    const d = deps({ createNote: async (n) => (wo.push(n.folderId), { id: 'n' }) });
    const res = await applyAssistantActions(
      { ...leer, ordner: [{ name: 'Italien', in: 'Reisen' }, { name: 'Reisen' }, { name: 'Grün', tags: ['garten'] }], notizen: [{ text: 'Rom', ordner: 'Reisen / Italien' }, { text: 'Paris', ordner: 'reisen' }, { text: 'x', ordner: 'Grün' }] },
      d.deps,
    );
    expect(d.log).toEqual(['ordner:Reisen:null', 'ordner:Italien:o-Reisen', 'ordner:Grün:null:garten']);
    expect(wo).toEqual(['o-Italien', 'o-Reisen', undefined]);
    expect(res).toMatchObject({ ordner: 3, notizen: 3, uebersprungen: ['In einen Ordner „Grün“ ließ sich nichts legen.'] });
  });

  it('räumt zuletzt auf und nimmt alles in umgekehrter Folge zurück', async () => {
    const d = deps({ ordner: [ordner('a', 'Alt'), ordner('b', 'Neu'), ordner('k', 'Kind', 'a')] });
    const res = await applyAssistantActions(
      { ...leer, ordnerAenderungen: [{ name: 'Alt', aufloesen: true }, { name: 'Neu', neuer_name: 'Ideen' }, { name: 'Kind', in: 'Ideen' }], tagAenderungen: [{ tag: 'x', neuer_name: 'y' }], notizen: [{ text: 'n', ordner: 'Ideen' }] },
      d.deps,
    );
    expect(d.log).toEqual(['ordner-neu:b:{"name":"Ideen"}', 'ordner-neu:k:{"parentId":"b"}', 'notiz:n', 'ordner-weg:a:false', 'tag:x:y']);
    d.log.length = 0;
    for (const s of [...res.rueckgaengig.schritte].reverse()) await s();
    expect(d.log).toEqual(['tag-wieder:x', 'ordner-wieder:a', 'ordner-neu:k:{"parentId":"a"}', 'ordner-neu:b:{"name":"Neu"}']);
  });

  it('verschiebt eine Notiz und legt nie etwas in einen Ordner, der sammelt oder in sich selbst', async () => {
    const n = { id: 'n1', body: 'T', deletedAt: null, updatedAt: '', folderId: null } as unknown as Note;
    const alle = [ordner('a', 'Reisen'), ordner('i', 'Italien', 'a'), ordner('s', 'Grün', null, { alle: true, tags: ['g'] })];
    const d = deps({ ordner: alle });
    d.deps.bestand.getNote = async () => n;
    const bezug = { id: 'n1', titel: 'T', stand: '' };
    await applyAssistantActions({ ...leer, notizAenderungen: [{ handle: 'N-1', bezug, ordner: 'Reisen/Italien', tags: ['urlaub'] }] }, d.deps);
    expect(d.log).toEqual(['notiz-neu:n1:{"body":"T\\n\\n#urlaub","folderId":"i"}']);
    d.log.length = 0;
    const res = await applyAssistantActions({ ...leer, notizAenderungen: [{ handle: 'N-1', bezug, ordner: 'Grün' }], ordnerAenderungen: [{ name: 'Reisen', in: 'Italien' }] }, d.deps);
    expect(d.log).toEqual([]);
    expect(res.uebersprungen).toHaveLength(2);
  });
});

describe('Haushaltsbuch und Geburtstage', () => {
  const eintrag = (o: Partial<Buchung> = {}): Buchung => ({
    id: 'b111111', betrag: 80000, art: 'aus', titel: 'Miete', kategorie: 'wohnen', datum: '2026-01-01', rrule: 'monthly', bis: null, ausnahmen: {}, notiz: null, personId: null, listId: null, taskId: null, createdAt: '', deletedAt: null, ...o,
  });
  const mitHaushalt = (buchungen: Buchung[]) => {
    const log: string[] = [];
    const angelegt: NeueBuchung[] = [];
    const haushalt: ApplyDeps['haushalt'] = {
      stand: async () => ({ kategorien: KATEGORIEN_VORGABE, buchungen }),
      anlegen: async (n) => {
        angelegt.push(n);
        return async () => void log.push(`weg:${n.titel}`);
      },
      aendern: async (x, s) => {
        log.push(`${s.was}:${x.id}`);
        return async () => void log.push(`zurück:${x.id}`);
      },
    };
    return { log, angelegt, haushalt };
  };

  it('Einträge landen an Person und Projekt, auch an einem eben angelegten, und gehen wieder weg', async () => {
    const h = mitHaushalt([]);
    const d = deps({ haushalt: h.haushalt, buchungBezug: { listId: 'ort', personId: null } });
    const r = await applyAssistantActions(
      { ...leer, listen: [{ name: 'Umzug' }], buchungen: [{ titel: 'Farbe', betrag: 30, art: 'ausgabe', liste: 'umzug', person: 'Anna' }, { titel: 'Pinsel', betrag: 5, art: 'ausgabe' }] },
      d.deps,
    );
    expect(h.angelegt).toMatchObject([{ titel: 'Farbe', betrag: 3000, listId: 'neu-Umzug', personId: 'p-Anna', datum: '2026-07-27' }, { titel: 'Pinsel', listId: 'ort', personId: null }]);
    expect(r.buchungen).toBe(2);
    await undoAppliedActions(r.rueckgaengig, zurueck(d));
    expect(h.log).toEqual(['weg:Pinsel', 'weg:Farbe']);
  });

  it('ändert über den Bezug und sagt, was nicht mehr ging', async () => {
    const h = mitHaushalt([eintrag(), eintrag({ id: 'weg', deletedAt: 'x' })]);
    const c = (id: string, o = {}) => ({ handle: 'B-x', bezug: { id, titel: `T ${id}`, serie: true }, betrag: 850, ...o });
    const r = await applyAssistantActions({ ...leer, buchungAenderungen: [c('b111111'), c('weg'), c('b111111', { nur_am: '2026-07-02' })] }, deps({ haushalt: h.haushalt }).deps);
    expect(h.log).toEqual(['ab:b111111']);
    expect(r.aenderungen).toBe(1);
    expect(r.uebersprungen).toEqual(['„T weg“ steht nicht mehr im Haushaltsbuch.', '„T b111111“ kommt an diesem Tag nicht mehr vor und bleibt, wie es ist.']);
  });

  it('ist es ausgeschaltet, wird nichts still verschluckt', async () => {
    const r = await applyAssistantActions({ ...leer, buchungen: [{ titel: 'x', betrag: 1, art: 'ausgabe' }] }, deps().deps);
    expect([r.buchungen, r.uebersprungen]).toEqual([0, ['Das Haushaltsbuch ist ausgeschaltet.']]);
  });

  it('ein Geburtstag kommt an die Person und lässt sich zurücknehmen', async () => {
    const d = deps({ people: [person('p1', 'Anna')] });
    const r = await applyAssistantActions({ ...leer, personen: [{ name: 'anna', geburtstag: '1990-05-12' }] }, d.deps);
    await undoAppliedActions(r.rueckgaengig, zurueck(d));
    expect(d.log).toEqual(['person-neu:p1:{"geburtstag":"1990-05-12"}', 'person-neu:p1:{"geburtstag":null}']);
  });
});
