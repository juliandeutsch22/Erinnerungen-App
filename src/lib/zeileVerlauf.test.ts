// zeileVerlauf.test.ts — das Gedächtnis der EINEN Zeile.
import { VERLAUF_MAX, verlaufErweitern, verlaufNachrichten, type Wechsel } from './zeileVerlauf';

describe('die Karte im Verlauf', () => {
  const karte = [
    { titel: 'Kartons besorgen', unter: 'Morgen', art: 'Aufgabe' },
    { titel: 'Kaution 1200 EUR', art: 'Notiz' },
  ];

  it('steht vor der nächsten Frage, nicht in der Antwort — sonst schriebe das Modell sie nach', () => {
    const m = verlaufNachrichten(verlaufErweitern([], 'Umzug planen', 'Mache ich.', karte), 'und die Schlüssel?');
    expect(m[1].content).toBe('Mache ich.');
    expect(m[2].content).toContain('Aufgabe „Kartons besorgen“ (Morgen); Notiz „Kaution 1200 EUR“');
    expect(m[2].content.endsWith('und die Schlüssel?')).toBe(true);
  });

  it('zählt auch ohne ein Wort dazu als Runde', () => {
    const v = verlaufErweitern([], 'Umzug planen', '', karte);
    expect(v).toHaveLength(1);
    expect(verlaufNachrichten(v, 'weiter')[1].content.length).toBeGreaterThan(0);
  });

  it('kappt lange Listen', () => {
    const viele = Array.from({ length: 12 }, (_, i) => ({ titel: `Nummer ${i + 1}`, art: 'Aufgabe' }));
    const k = verlaufErweitern([], 'f', '', viele)[0].karte;
    expect(k).toContain('Nummer 8');
    expect(k).not.toContain('Nummer 9');
    expect(k).toContain('… und 4 weitere');
  });
});

describe('verlaufNachrichten', () => {
  const w = (n: number): Wechsel => ({ frage: `frage ${n}`, antwort: `antwort ${n}` });

  it('setzt die neue Frage ans Ende', () => {
    const m = verlaufNachrichten([w(1)], 'und die zweite?');
    expect(m.map((x) => x.role)).toEqual(['user', 'assistant', 'user']);
    expect(m.at(-1)?.content).toBe('und die zweite?');
  });

  it('nimmt nur die letzten Runden mit', () => {
    const alle = [w(1), w(2), w(3), w(4), w(5)];
    const m = verlaufNachrichten(alle, 'weiter');
    // VERLAUF_MAX Runden à zwei Nachrichten, plus die neue Frage.
    expect(m).toHaveLength(VERLAUF_MAX * 2 + 1);
    expect(m[0].content).toBe('frage 3');
  });

  it('kommt ohne Verlauf klar — dann ist es ein Einzelschuss wie vorher', () => {
    const m = verlaufNachrichten([], 'Was steht morgen an?');
    expect(m).toHaveLength(1);
    expect(m[0].role).toBe('user');
  });
});

describe('verlaufErweitern', () => {
  it('hängt an und kappt bei VERLAUF_MAX', () => {
    let v: Wechsel[] = [];
    for (let i = 1; i <= 5; i += 1) v = verlaufErweitern(v, `f${i}`, `a${i}`);
    expect(v).toHaveLength(VERLAUF_MAX);
    expect(v[0].frage).toBe('f3');
    expect(v.at(-1)?.frage).toBe('f5');
  });

  it('nimmt eine Runde OHNE Antwort nicht auf', () => {
    const v = verlaufErweitern([], 'Sortier meinen Tag', '   ');
    expect(v).toEqual([]);
  });

  it('nimmt eine Runde ohne Frage nicht auf', () => {
    const v = verlaufErweitern([], '  ', 'Alles ruhig.');
    expect(v).toEqual([]);
  });
});
